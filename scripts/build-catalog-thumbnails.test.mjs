import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { buildThumbnails, listSources } from "./build-catalog-thumbnails.mjs";

const a = "https://www.lawson.co.jp/a.png";
const b = "https://www.family.co.jp/b.png";
const apiOptions = { apiUrl: "https://fixture.example/v1/", apiKey: "fixture-key" };

test("catalogue uses the existing authenticated pagination contract and deduplicates sources", async () => {
	let calls = 0;
	const sources = await listSources({
		...apiOptions,
		fetcher: async (url, options) => {
			assert.equal(url.pathname, "/v1/products");
			assert.equal(url.searchParams.get("status"), "all");
			assert.equal(options.redirect, "error");
			assert.equal(options.headers["x-api-key"], "fixture-key");
			return calls++ === 0
				? Response.json({ products: [{ images: [a, "https://other.example/a.png"] }], nextCursor: "next" })
				: (assert.equal(url.searchParams.get("cursor"), "next"),
					Response.json({ products: [{ images: [b, a] }] }));
		},
	});
	assert.deepEqual(sources, [b, a]);
	assert.equal(calls, 2);
});

test("catalogue failures are not mistaken for an empty or complete catalogue", async () => {
	await assert.rejects(listSources({
		...apiOptions,
		fetcher: async () => Response.json({ products: [], nextCursor: "stuck" }),
	}), /cursor/);
	await assert.rejects(listSources({
		...apiOptions,
		fetcher: async () => new Response(null, { status: 503 }),
	}), /503/);
});

test("one download yields seven verified WebPs; unsuccessful sources remain on fallback", async () => {
	const directory = await mkdtemp(join(tmpdir(), "catalog-thumbnails-test-"));
	try {
		let downloads = 0;
		const fixture = await sharp({
			create: { width: 700, height: 400, channels: 3, background: "#139452" },
		}).png().toBuffer();
		const { manifest, failed, outputBytes } = await buildThumbnails({
			sources: [a, b], directory,
			fetcher: async (url) => {
				downloads++;
				return String(url) === a ? new Response(fixture) : new Response(null, { status: 404 });
			},
		});
		assert.equal(downloads, 2);
		assert.equal(failed, 1);
		assert.equal(manifest[b], undefined);
		assert.match(manifest[a], /^[a-f0-9]{64}$/);
		assert.equal((await readdir(directory)).length, 7);
		const small = await readFile(join(directory, `${manifest[a]}-320.webp`));
		const large = await readFile(join(directory, `${manifest[a]}-1600.webp`));
		const smallMetadata = await sharp(small).metadata();
		assert.equal(smallMetadata.format, "webp");
		assert.equal(smallMetadata.width, 320);
		assert.equal((await sharp(large).metadata()).width, 700);
		assert.ok(outputBytes > small.length);
		const rerun = await buildThumbnails({
			sources: [a], directory, fetcher: async () => new Response(fixture),
		});
		assert.equal(rerun.manifest[a], manifest[a]);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});

test("redirects outside the existing retailer allowlist are not followed", async () => {
	const directory = await mkdtemp(join(tmpdir(), "catalog-thumbnails-redirect-"));
	try {
		let requests = 0;
		await assert.rejects(buildThumbnails({
			sources: [a], directory,
			fetcher: async () => {
				requests++;
				return new Response(null, { status: 302, headers: { location: "https://other.example/image" } });
			},
		}), /coverage too low/);
		assert.equal(requests, 1);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});
