import "./style.css";
export const metadata = { title: "CarStudio 360 · Showroom" };
export default function Root({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en">
			<body>{children}</body>
		</html>
	);
}
