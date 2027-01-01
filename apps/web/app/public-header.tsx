"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronDown, Menu, X } from "lucide-react";
import { Wordmark } from "./branding";
import { useBrand } from "./studio-name";
import "./home.css";

export function PublicHeader({
	staffName,
	dashboard,
	actions,
}: {
	staffName?: string;
	dashboard: "customer" | "admin" | "staff" | null | undefined;
	actions?: ReactNode;
}) {
	const path = usePathname(),
		brand = useBrand();
	const [menu, toggle] = useState(false);
	return (
		<header>
			<div className="homeWrap homeNav">
				<Link href="/" aria-label={brand.name + " home"}>
					<Wordmark />
				</Link>
				<nav id="homeMenu" aria-label="Main menu" data-open={menu}>
					{Object.entries({
						"/": "Home",
						"/about": "About",
						"/showroom": "Showroom",
						"/gallery": "Gallery",
						"/reviews": "Reviews",
					}).map(([href, title]) => (
						<Link
							key={href}
							href={href}
							aria-current={path === href ? "page" : undefined}
							onClick={() => toggle(false)}
						>
							{title}
						</Link>
					))}
					<details
						onBlur={(e) => {
							if (!e.currentTarget.contains(e.relatedTarget))
								e.currentTarget.open = false;
						}}
						onKeyDown={(e) => {
							if (e.key === "Escape") {
								e.currentTarget.open = false;
								e.currentTarget.querySelector("summary")?.focus();
							}
						}}
					>
						<summary>
							More <ChevronDown size={14} />
						</summary>
						<div>
							{Object.entries({
								"/#services": "Services",
								"/#blog": "Blog",
							}).map(([href, title]) => (
								<Link
									key={href}
									href={href}
									onClick={(e) => {
										e.currentTarget.closest("details")?.removeAttribute("open");
										toggle(false);
									}}
								>
									{title}
								</Link>
							))}
							{dashboard === "admin" && (
								<>
									<Link href="/customer">Customer</Link>
									<Link href="/staff">Staff</Link>
								</>
							)}
						</div>
					</details>
					<Link
						href="/contact"
						aria-current={path === "/contact" ? "page" : undefined}
						onClick={() => toggle(false)}
					>
						Contact us
					</Link>
					{dashboard === null && (
						<Link
							className="compactSignup"
							href="/customer?create=1"
							onClick={() => toggle(false)}
						>
							Sign up
						</Link>
					)}
				</nav>
				<div className="homeAccount">
					{actions ??
						(dashboard === undefined ? null : dashboard ? (
							<Link className="homeCta" href={`/${dashboard}`}>
								{dashboard === "customer" ? (
									"My account"
								) : staffName ? (
									<span className="homeStaff" title={staffName}>
										<b>{staffName}</b> <small>Staff</small>
									</span>
								) : (
									<>
										{dashboard === "admin" ? "Admin" : "Staff"}
										<span className="dashboardSuffix"> dashboard</span>
									</>
								)}
							</Link>
						) : (
							<>
								<Link href="/customer">Sign in</Link>
								<Link className="homeCta" href="/customer?create=1">
									Sign up <ArrowUpRight size={16} />
								</Link>
							</>
						))}
					<button
						type="button"
						aria-expanded={menu}
						aria-controls="homeMenu"
						aria-label="Menu"
						onClick={() => toggle(!menu)}
					>
						{menu ? <X /> : <Menu />}
					</button>
				</div>
			</div>
		</header>
	);
}
