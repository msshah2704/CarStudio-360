export async function compress(file: File) {
	if (
		file.size > 12 * 1024 * 1024 ||
		!["image/jpeg", "image/png", "image/webp"].includes(file.type)
	)
		throw Error("Choose a JPEG, PNG or WebP under 12 MB.");
	const bitmap = await createImageBitmap(file);
	try {
		const canvas = document.createElement("canvas"),
			ctx = canvas.getContext("2d");
		if (!ctx) throw Error("Cannot preview this photo.");
		for (const size of [900, 700, 540, 400, 300]) {
			const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
			canvas.width = Math.max(1, Math.round(bitmap.width * scale));
			canvas.height = Math.max(1, Math.round(bitmap.height * scale));
			ctx.fillStyle = "#191919";
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
			const result = canvas.toDataURL("image/jpeg", 0.82).split(",")[1];
			if (result && result.length <= 88000) return result;
		}
		throw Error("Choose a smaller photo.");
	} finally {
		bitmap.close();
	}
}
