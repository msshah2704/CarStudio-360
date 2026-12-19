"use client";
import { useRouter } from "next/navigation";
import Catalogue from "../catalogue";
export default function Demo() {
	const router = useRouter();
	return (
		<Catalogue
			demo
			permissions={[]}
			showroom="Guest demo · Read only"
			back={() => router.push("/")}
		/>
	);
}
