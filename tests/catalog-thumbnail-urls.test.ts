import { describe, expect, it } from "vitest";
import { getProductImageUrl } from "../src/features/products/model/product-images";

describe("catalogue thumbnail URLs", () => {
	const retailer = "https://www.lawson.co.jp/photo.png";
	const key = "a".repeat(64);

	it("uses deployment static assets for mirrored sources and supported variants", () => {
		expect(getProductImageUrl(retailer, 640, { [retailer]: key })).toBe(
			`/catalog-thumbnails/${key}-640.webp`,
		);
	});

	it("retains the proxy when the image or requested variant was not mirrored", () => {
		expect(getProductImageUrl(retailer, 640, {})).toBe(
			`/api/image?url=${encodeURIComponent(retailer)}&w=640`,
		);
		expect(getProductImageUrl(retailer, undefined, { [retailer]: key })).toBe(
			`/api/image?url=${encodeURIComponent(retailer)}`,
		);
	});
});
