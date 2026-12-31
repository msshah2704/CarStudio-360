import { useSyncExternalStore } from "react";
import { api } from "./studio-api";
export const defaults = { name: "MonsterTheCarWorld", logo: "", version: 0 };
export type Brand = typeof defaults;
let current = defaults,
	revision = 0;
let mark: HTMLImageElement | undefined;
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
	listeners.add(fn);
	return () => {
		listeners.delete(fn);
	};
}
export function useBrand() {
	return useSyncExternalStore(
		subscribe,
		() => current,
		() => defaults,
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
	current = next;
	mark = image;
	for (const fn of listeners) fn();
}
