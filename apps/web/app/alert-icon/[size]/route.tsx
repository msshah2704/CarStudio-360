import { ImageResponse } from "next/og";
export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ size: string }> },
) {
	const { size } = await params;
	if (!["192", "512"].includes(size))
		return new Response(null, { status: 404 });
	const width = Number(size);
	return new ImageResponse(
		<div
			style={{
				width,
				height: width,
				background: "#101316",
				color: "#ff812d",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				fontSize: width * 0.59,
				fontWeight: 700,
			}}
		>
			M
		</div>,
		{ width, height: width },
	);
}
