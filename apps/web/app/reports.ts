export * from "../../../packages/validation/reports";
export function download(name: string, file: Blob) {
	const a = document.createElement("a");
	a.href = URL.createObjectURL(file);
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
