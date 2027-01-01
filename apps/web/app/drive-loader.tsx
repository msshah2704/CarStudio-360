import "./drive-loader.css";

// Keep the car mounted across route changes so its exit can finish after Suspense resolves.
export function DriveLoader() {
	return (
		<div className="driveLoader" aria-hidden="true">
			<div className="driveTrack">
				<div className="driveSmoke">
					<span />
					<span />
					<span />
				</div>
				<div className="driveCar">
					<svg aria-hidden="true" viewBox="0 0 180 64" fill="none">
						<defs>
							<linearGradient id="drivePaint" x2="0" y2="1">
								<stop stopColor="#fff5df" />
								<stop offset=".47" stopColor="#ff9a50" />
								<stop offset=".53" stopColor="#fb7423" />
								<stop offset="1" stopColor="#9e310d" />
							</linearGradient>
						</defs>
						<ellipse cx="92" cy="57" rx="81" ry="3" fill="#000" />
						<path
							d="M9 43L13 26 37 23Q62 6 83 7Q100 6 127 26L160 31Q174 34 174 47L168 51H12Z"
							fill="url(#drivePaint)"
						/>
						<path
							d="M45 24Q62 10 81 10L76 25ZM85 10Q99 10 121 26L80 25Z"
							fill="#0f202c"
						/>
						<path d="M12 27H34L29 32H12Z" fill="#ff3430" />
						<path d="M149 32L167 35 171 39H157Z" fill="#fffbe6" />
						<path d="M58 46L120 36 112 46Z" fill="#6c260f" />
						<path d="M8 50H175" stroke="#1c2731" strokeWidth="3" />
						{[40, 142].map((x) => (
							<g key={x} transform={`translate(${x} 45)`}>
								<circle r="15" fill="#080c10" />
								<circle
									r="10"
									fill="#243543"
									stroke="#cdd9df"
									strokeWidth="2"
								/>
								<path
									className="driveWheel"
									d="M0-10V10M-9-5L9 5M9-5L-9 5"
									stroke="#cedde5"
									strokeWidth="2"
								/>
								<circle r="3" fill="#0a1015" />
							</g>
						))}
					</svg>
				</div>
			</div>
		</div>
	);
}
