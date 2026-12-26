import { useRef, useState, useEffect, type ReactNode } from "react";
import {
	LayoutDashboard,
	SlidersHorizontal,
	Boxes,
	Car,
	Newspaper,
	Palette,
	Contact,
	Users,
	ReceiptText,
	ClipboardList,
	UserPlus,
	ShieldCheck,
	KeyRound,
	BookOpen,
	PanelLeftClose,
	PanelLeftOpen,
	Menu,
	X,
	type LucideIcon,
} from "lucide-react";

const groups = [
	[
		"Workspace",
		[
			"overview",
			"configure",
			"customers",
			"myCustomers",
			"jobs",
			"tasks",
			"quotes",
			"inbox",
			"billing",
			"reviews",
		],
	],
	["Referrals", ["referrals"]],
	["Catalogue", ["products", "vehicles", "manage"]],
	["Team", ["employees", "staff", "access"]],
	["Settings", ["website", "branding", "settings", "password"]],
] as const;
const icons: Record<string, LucideIcon> = {
	overview: LayoutDashboard,
	configure: SlidersHorizontal,
	customers: Users,
	myCustomers: Users,
	jobs: ClipboardList,
	tasks: ClipboardList,
	quotes: ReceiptText,
	inbox: BookOpen,
	settings: SlidersHorizontal,
	referrals: Contact,
	billing: ReceiptText,
	reviews: BookOpen,
	products: Boxes,
	vehicles: Car,
	manage: BookOpen,
	employees: Contact,
	staff: UserPlus,
	access: ShieldCheck,
	website: Newspaper,
	branding: Palette,
	password: KeyRound,
};

export function Workspace({
	actions,
	view,
	navigate,
	extra,
	children,
}: {
	actions: string[][];
	view: string;
	navigate: (key: string) => void;
	extra: ReactNode;
	children: ReactNode;
}) {
	const [compact, setCompact] = useState(false);
	const drawer = useRef<HTMLDialogElement>(null);
	const content = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const desktop = matchMedia("(min-width: 1200px)");
		function close() {
			if (desktop.matches) drawer.current?.close();
		}
		desktop.addEventListener("change", close);
		return () => desktop.removeEventListener("change", close);
	}, []);
	const titles = new Map(actions.map(([key, name]) => [key, name]));
	const navigation = (
		<nav aria-label="Dashboard actions">
			{groups.map(([group, keys]) => {
				const visible = keys.filter((key) => titles.has(key));
				return visible.length ? (
					<div key={group} className="railGroup">
						<span>{group}</span>
						{visible.map((key) => {
							const Icon = icons[key];
							return (
								<button
									type="button"
									key={key}
									title={titles.get(key)}
									aria-label={titles.get(key)}
									aria-pressed={view === key}
									onClick={() => {
										drawer.current?.close();
										navigate(key);
										content.current?.focus({ preventScroll: true });
										window.scrollTo(0, 0);
									}}
								>
									<Icon size={17} aria-hidden="true" />
									<span>{titles.get(key)}</span>
								</button>
							);
						})}
					</div>
				) : null;
			})}
			{extra}
		</nav>
	);
	return (
		<div className="workspace" data-compact={compact}>
			<aside className="workspaceRail">
				<button
					className="railToggle"
					type="button"
					aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
					aria-expanded={!compact}
					onClick={() => setCompact(!compact)}
				>
					{compact ? (
						<PanelLeftOpen size={18} />
					) : (
						<>
							<span>Navigation</span>
							<PanelLeftClose size={18} />
						</>
					)}
				</button>
				{navigation}
			</aside>
			<button
				className="openDrawer quiet"
				type="button"
				aria-label="Dashboard menu"
				aria-haspopup="dialog"
				onClick={() => drawer.current?.showModal()}
			>
				<Menu size={18} />
				{titles.get(view)}
			</button>
			<dialog
				aria-label="Dashboard menu"
				ref={drawer}
				className="workspaceDrawer"
			>
				<button
					type="button"
					className="railToggle"
					onClick={() => drawer.current?.close()}
				>
					Close menu
					<X size={18} />
				</button>
				{navigation}
			</dialog>
			<div className="workspaceBody" ref={content} tabIndex={-1}>
				{children}
			</div>
		</div>
	);
}
