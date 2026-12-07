import { createHash } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { isAllowedProductImageUrl } from "../src/features/products/model/product-image-source.ts";

import { productImageWidths } from "../src/features/products/model/product-image-widths.ts";
const maxImageBytes = 8 * 1024 * 1024;
const maxPixels = 8_000_000;
const maxImages = 1500;
const maxOutputBytes = 100 * 1024 * 1024;

function isAllowed(source) {
	try {
		return source.length <= 2048 && isAllowedProductImageUrl(new URL(source));
	} catch {
		return false;
	}
}

export async function listSources({ apiUrl, apiKey, fetcher = fetch }) {
	const base = apiUrl.replace(/\/+$/, "");
	const sources = new Set();
	const cursors = new Set();
	let cursor;
	for (let page = 0; page < 100; page++) {
		const url = new URL(`${base}/products`);
		url.searchParams.set("status", "all");
		url.searchParams.set("limit", "100");
		if (cursor) url.searchParams.set("cursor", cursor);
		const response = await fetcher(url, {
			headers: { "x-api-key": apiKey },
			redirect: "error",
			signal: AbortSignal.timeout(15_000),
		});
		if (!response.ok) throw new Error(`Product API returned ${response.status}`);
		const catalog = await response.json();
		if (!Array.isArray(catalog?.products)) throw new Error("Invalid catalogue");
		for (const product of catalog.products) {
			if (!Array.isArray(product?.images)) throw new Error("Invalid product images");
			for (const source of product.images) {
				if (typeof source === "string" && isAllowed(source)) sources.add(source);
			}
			if (sources.size > maxImages) throw new Error("Catalogue thumbnail limit exceeded");
		}
		cursor = catalog.nextCursor;
		if (cursor === undefined || cursor === null) return [...sources].sort();
		if (typeof cursor !== "string" || !cursor || cursors.has(cursor)) {
			throw new Error("Invalid or repeated catalogue cursor");
		}
		cursors.add(cursor);
	}
	throw new Error("Catalogue thumbnail pagination limit exceeded");
}

async function download(source, fetcher) {
	let url = new URL(source);
	const signal = AbortSignal.timeout(10_000);
	for (let hops = 0; hops <= 3; hops++) {
		if (!isAllowedProductImageUrl(url)) throw new Error("Unsupported image source");
		const response = await fetcher(url, {
			redirect: "manual",
			headers: { "user-agent": "TakonbiniImageProxy/1.0" },
			signal,
		});
		if ([301, 302, 303, 307, 308].includes(response.status)) {
			await response.body?.cancel();
			const location = response.headers.get("location");
			if (!location || hops === 3) throw new Error("Invalid image redirect");
			url = new URL(location, url);
			continue;
		}
		if (!response.ok || !response.body ||
			Number(response.headers.get("content-length")) > maxImageBytes) {
			await response.body?.cancel();
			throw new Error("Image unavailable or too large");
		}
		const chunks = [];
		let size = 0;
		const reader = response.body.getReader();
		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				size += value.byteLength;
				if (size > maxImageBytes) throw new Error("Image too large");
				chunks.push(value);
			}
			return Buffer.concat(chunks, size);
		} catch (error) {
			await reader.cancel().catch(() => undefined);
			throw error;
		}
	}
	throw new Error("Image redirect limit exceeded");
}

function hasRasterSignature(bytes) {
	return (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
		bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
		(bytes.toString("ascii", 0, 4) === "RIFF" &&
			bytes.toString("ascii", 8, 12) === "WEBP") ||
		(bytes.toString("ascii", 4, 8) === "ftyp" &&
			bytes.toString("ascii", 8, 12) === "avif");
}

export async function buildThumbnails({ sources, directory, fetcher = fetch }) {
	const manifest = Object.create(null);
	const written = new Set();
	let failed = 0;
	let outputBytes = 0;
	let next = 0;
	await mkdir(directory, { recursive: true });
	async function generateOne(source) {
		let variants;
		try {
			const bytes = await download(source, fetcher);
			if (!hasRasterSignature(bytes)) throw new Error("Unsupported image format");
			const image = sharp(bytes, { limitInputPixels: maxPixels, failOn: "warning", animated: false });
			const metadata = await image.metadata();
			if (!["jpeg", "png", "webp", "avif", "heif"].includes(metadata.format) ||
				(metadata.format === "heif" && metadata.compression !== "av1") || (metadata.pages ?? 1) > 1) {
				throw new Error("Unsupported image format");
			}
			variants = [];
			for (const width of productImageWidths) {
				const data = await image.clone().rotate().flatten({ background: "white" })
					.resize({ width, height: width, fit: "inside", withoutEnlargement: true })
					.webp({ quality: 80, effort: 2 }).timeout({ seconds: 3 }).toBuffer();
				variants.push([width, data]);
			}
		} catch {
			failed++;
			return;
		}
		const hash = createHash("sha256");
		for (const [, data] of variants) hash.update(data);
		const key = hash.digest("hex");
		if (!written.has(key)) {
			outputBytes += variants.reduce((total, [, data]) => total + data.byteLength, 0);
			if (outputBytes > maxOutputBytes) throw new Error("Thumbnail output budget exceeded");
			written.add(key);
			await Promise.all(variants.map(([width, data]) =>
				writeFile(join(directory, `${key}-${width}.webp`), data)));
		}
		manifest[source] = key;
	}
	const workers = await Promise.allSettled(Array.from({ length: 3 }, async () => {
		while (next < sources.length) await generateOne(sources[next++]);
	}));
	const failure = workers.find((worker) => worker.status === "rejected");
	if (failure) throw failure.reason;
	if (sources.length === 0 || failed >= sources.length ||
		(failed > 2 && failed / sources.length > 0.1)) {
		throw new Error(`Thumbnail coverage too low (${sources.length - failed}/${sources.length}); refusing to publish`);
	}
	return { manifest, failed, outputBytes };
}

async function main() {
	if (process.env.CATALOG_STATIC_THUMBNAILS !== "1") return;
	const apiUrl = process.env.PRODUCTS_API_URL;
	const apiKey = process.env.PRODUCTS_API_KEY;
	if (!apiUrl || !apiKey) throw new Error("Missing thumbnail catalogue API configuration");
	const manifestPath = resolve("src/generated/catalog-thumbnails.json");
	const directory = resolve("public/catalog-thumbnails");
	const stage = resolve(".catalog-thumbnails-staging");
	await rm(stage, { recursive: true, force: true });
	try {
		const sources = await listSources({ apiUrl, apiKey });
		const { manifest, failed, outputBytes } = await buildThumbnails({ sources, directory: stage });
		await rm(directory, { recursive: true, force: true });
		await rename(stage, directory);
		await writeFile(`${manifestPath}.tmp`, `${JSON.stringify(manifest)}\n`);
		await rename(`${manifestPath}.tmp`, manifestPath);
		console.log(`Static thumbnails: ${sources.length - failed}/${sources.length} images; ${outputBytes} bytes; ${failed} will use the existing fallback`);
	} finally {
		await rm(stage, { recursive: true, force: true });
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	main().catch((error) => {
		console.error("Static thumbnail generation failed:", error.message);
		process.exitCode = 1;
	});
}
