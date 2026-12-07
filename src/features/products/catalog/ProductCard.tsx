import * as stylex from "@stylexjs/stylex";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
	catalogImageSizes,
	getProductImageSrcSet,
	getProductImageUrl,
} from "@/features/products/model/product-images";
import { isSafari } from "@/features/products/model/product-navigation";
import type {
	ActiveCatalogProduct,
	ProductFilters,
} from "@/features/products/products.contracts";
import { resolveSupportedLanguage } from "@/localization";
import { storeTextStyles } from "@/styles/stores.stylex";
import { colors } from "../../../styles/colors.stylex";
import { conditions } from "../../../styles/conditions.stylex";
import {
	formatPrice,
	isFutureReleaseDate,
	resolveProductText,
} from "../model/product-display";
import {
	type CategoryLabelKey,
	categoryLabelKeys,
	type StoreLabelKey,
	storeLabelKeys,
} from "../model/product-labels";

interface ProductCardProps {
	product: ActiveCatalogProduct;
	imagePriority?: boolean;
	filters?: ProductFilters;
	onPreview?: (product: ActiveCatalogProduct) => void;
}
export default function ProductCard({
	product,
	imagePriority = false,
	filters,
	onPreview,
}: ProductCardProps) {
	const { t, i18n } = useTranslation();
	const language =
		resolveSupportedLanguage(i18n.resolvedLanguage ?? i18n.language) ?? "en";
	const navigate = useNavigate();
	const router = useRouter();
	const [imageError, setImageError] = useState(false);
	const [imageLoaded, setImageLoaded] = useState(false);
	const [isSafariNavigating, setIsSafariNavigating] = useState(false);
	const imageRef = useRef<HTMLImageElement | null>(null);
	const image = product.images[0];
	const imageSrc = image ? getProductImageUrl(image, 640) : undefined;
	const titleContent = resolveProductText(product.title, language);
	const title = titleContent.text;
	const storeLabelKey =
		storeLabelKeys[product.store as keyof typeof storeLabelKeys];
	const categoryLabelKey =
		product.category &&
		categoryLabelKeys[product.category as keyof typeof categoryLabelKeys];
	const showLoading = Boolean(imageSrc && !imageError && !imageLoaded);
	const isReleaseSoon = isFutureReleaseDate(product.releaseDate);
	const viewTransitionName = `product-image-${product.id}`;
	useEffect(() => {
		setImageError(false);
		setImageLoaded(false);
	}, []);
	useEffect(() => {
		if (imageRef.current?.complete && imageRef.current.naturalWidth > 0) {
			setImageLoaded(true);
		}
	}, []);
	return (
		<Link
			to="/products/$id"
			params={{
				id: product.id,
			}}
			search={filters}
			aria-label={title}
			preload="intent"
			onClick={(event) => {
				if (
					event.button !== 0 ||
					event.metaKey ||
					event.ctrlKey ||
					event.shiftKey ||
					event.altKey
				)
					return;
				event.preventDefault();
				if (onPreview) {
					onPreview(product);
					return;
				}
				if (isSafari()) {
					setIsSafariNavigating(true);
					const unsubscribe = router.subscribe("onResolved", () => {
						unsubscribe();
						setIsSafariNavigating(false);
					});
				}
				const viewTransition =
					typeof document.startViewTransition === "function" &&
					!isSafari() &&
					!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
				navigate({
					to: "/products/$id",
					params: {
						id: product.id,
					},
					...(filters
						? {
								search: filters,
							}
						: {}),
					...(viewTransition
						? {
								viewTransition: true,
							}
						: {}),
				});
			}}
			data-product-id={product.id}
			data-store={product.store}
			{...stylex.props(layoutStyles.card)}
		>
			<article data-slot="product-card" {...stylex.props(layoutStyles.article)}>
				<div {...stylex.props(layoutStyles.imageCanvas)}>
					{isSafari() && isSafariNavigating ? (
						<div {...stylex.props(layoutStyles.safariOverlay)}>
							<span {...stylex.props(layoutStyles.spinner)} />
							{t("product.loading")}
						</div>
					) : null}
					{showLoading ? (
						<div {...stylex.props(layoutStyles.loadingOverlay)}>
							{t("product.imageLoading")}
						</div>
					) : null}
					{imageSrc && !imageError ? (
						<img
							data-slot="product-card-image"
							ref={imageRef}
							src={imageSrc}
							srcSet={image ? getProductImageSrcSet(image) : undefined}
							sizes={catalogImageSizes}
							alt={title}
							style={
								isSafari()
									? undefined
									: {
											viewTransitionName,
										}
							}
							onError={() => setImageError(true)}
							onLoad={() => setImageLoaded(true)}
							decoding="async"
							loading={imagePriority ? "eager" : "lazy"}
							fetchPriority={imagePriority ? "high" : undefined}
							{...stylex.props(layoutStyles.image)}
						/>
					) : (
						<div {...stylex.props(layoutStyles.imageFallback)}>
							<span>{t("product.noImage")}</span>
						</div>
					)}

					{isReleaseSoon ? (
						<span {...stylex.props(layoutStyles.upcomingBadge)}>
							{t("product.releaseSoon")}
						</span>
					) : product.isNew ? (
						<span {...stylex.props(layoutStyles.newBadge)}>
							{t("product.new")}
						</span>
					) : null}
				</div>

				<div {...stylex.props(layoutStyles.copy)}>
					<div {...stylex.props(layoutStyles.storeRow)}>
						<span
							{...stylex.props(
								layoutStyles.storeLabel,
								storeTextStyles[product.store],
							)}
						>
							{storeLabelKey
								? t(storeLabelKey as StoreLabelKey)
								: product.store}
						</span>
					</div>

					<div {...stylex.props(layoutStyles.titleRow)}>
						<h2
							lang={
								titleContent.language === "zh"
									? "zh-Hant"
									: titleContent.language
							}
							{...stylex.props(layoutStyles.title)}
						>
							{title}
						</h2>
						{titleContent.fallback && (
			…1668 tokens truncated…ast-child": "wrap",
		},
	},
	title: {
		fontSize: { default: "18px", [conditions.compactCatalog]: "17px" },
		lineHeight: 1.4,
		fontWeight: 500,
		color: colors.foreground,
		textWrap: "pretty",
		overflowWrap: "anywhere",
	},
	metadata: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: "0.75rem",
		flexWrap: {
			default: null,
			":last-child": "wrap",
		},
	},
	category: {
		fontSize: "0.75rem",
		lineHeight: "1rem",
		color: colors.mutedForeground,
	},
	price: {
		fontSize: "16px",
		fontWeight: 500,
		fontVariantNumeric: "tabular-nums",
		color: colors.foreground,
	},
});
