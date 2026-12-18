import "./style.css";
export const metadata = { title: "Staff access · CarStudio 360" };
export default function Root({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en">
			<body>{children}</body>
		</html>
	);
}
