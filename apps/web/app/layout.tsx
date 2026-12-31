import "./style.css";
import "./showroom.css";
import { BrandHead } from "./branding";
export const dynamic = "force-dynamic";
export const metadata = { title: "MonsterTheCarWorld · Showroom" };
export default function Root({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en">
			<body>
				<BrandHead />
				{children}
			</body>
		</html>
	);
}
