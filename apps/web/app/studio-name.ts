import { createContext, useContext, useSyncExternalStore } from "react";
import { api } from "./studio-api";
import { type Brand, defaults, displayBrand, pendingBrand } from "./brand-data";
export { type Brand, defaults } from "./brand-data";
export const InitialBrand = createContext<Brand>(pendingBrand);
let current: Brand = defaults,
	revision = 0;
let initialized = false;
let mark: HTMLImageElement | undefined;
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
	listeners.add(fn);
	return () => {
		listeners.delete(fn);
	};
}
export function useBrand(): Brand {
	const initial = useContext(InitialBrand);
	return useSyncExternalStore(
		subscribe,
		() => (initialized ? current : initial),
		() => initial,
	);
}
export function studioName(value?: string) {
	return current.version ||
		!value ||
		/^(north|south) studio$/i.test(value.trim())
		? current.name
		: value;
}
export const brandImage = () => mark;
export const logoUrl = (logo: string) => "data:image/png;base64," + logo;
export async function refreshBrand(saved?: Brand) {
	const ticket = ++revision;
	const data = saved ?? (await api("branding"));
	if (!Number.isInteger(data?.version)) return;
	const next: Brand = data.version ? data : defaults;
	let image: HTMLImageElement | undefined;
	if (next.logo) {
		image = new Image();
		image.src = logoUrl(next.logo);
		try {
			await image.decode();
		} catch {
			image = undefined;
		}
	}
	if (ticket !== revision) return;
	current = displayBrand(next);
	initialized = true;
	mark = image;
	for (const fn of listeners) fn();
}
