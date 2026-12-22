/** What the sign-in steps say, for Clerk (a Kite page) or GitHub (a code). */
export default function signInWords(method) {
	if (method === "clerk") {
		return {
			about:
				"Sign in with Google or email on Kite's sign-in page. Kite Cloud keeps only your account name.",
			button: "Sign in",
			title: "Finish sign-in in your browser",
			open: "Open sign-in page",
			waiting:
				"Check that the page shows this code, then tap Link. Kite signs in by itself…",
			copy: false,
		};
	}
	return {
		about:
			"Kite asks GitHub only for your username. No GitHub access to your code is requested.",
		button: "Sign in with GitHub",
		title: "Enter this code on GitHub",
		open: "Copy code and open GitHub",
		waiting: "Waiting for you to approve on GitHub…",
		copy: true,
	};
}
