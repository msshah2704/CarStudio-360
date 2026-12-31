import Link from "next/link";
import {
	ArrowUpRight,
	Car,
	Images,
	MapPin,
	MessagesSquare,
} from "lucide-react";

const destinations = [
	{
		href: "showroom",
		title: "Customize your car",
		detail: "Compare upgrades and prices",
		icon: Car,
	},
	{
		href: "gallery",
		title: "Browse the gallery",
		detail: "Explore finishes and styling",
		icon: Images,
	},
	{
		href: "reviews",
		title: "Read reviews",
		detail: "Hear from other drivers",
		icon: MessagesSquare,
	},
	{
		href: "contact",
		title: "Visit the studio",
		detail: "Find directions and opening hours",
		icon: MapPin,
	},
];

export function StudioLinks({ page }: { page: string }) {
	return (
		<aside className="studioLinks" aria-label="Explore the studio">
			{destinations
				.filter(
					(item) =>
						item.href !== page &&
						(page !== "about" || item.href !== "showroom"),
				)
				.map(({ href, title, detail, icon: Icon }) => (
					<Link key={href} href={`/${href}`}>
						<Icon aria-hidden="true" />
						<span>
							<b>{title}</b>
							<span>{detail}</span>
						</span>
						<ArrowUpRight aria-hidden="true" />
					</Link>
				))}
		</aside>
	);
}
