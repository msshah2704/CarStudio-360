import type { ComponentProps } from "react";
export function Button(props: ComponentProps<"button">) {
	return <button type="button" {...props} />;
}
export function Field({
	label,
	...props
}: ComponentProps<"input"> & { label: string }) {
	return (
		<label>
			{label}
			<input {...props} />
		</label>
	);
}
