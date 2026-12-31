export const defaults = { name: "CarStudio 360", logo: "", version: 0 };
export type Brand = typeof defaults & {
	logoSize?: number | "standard" | "large";
	showName?: boolean;
};

export const pendingBrand: Brand = { name: "", logo: "", version: -1 };
export function displayBrand(b: Brand): Brand {
	if (!b.version) return defaults;
	return b.name ? b : { ...b, name: "Showroom", showName: false };
}
