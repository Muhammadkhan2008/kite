/**
 * What the sign-in steps say, for Clerk (a Kite page) or GitHub (a code).
 * Until the server said which, these are the words of Kite's own server.
 */
export default function signInWords(method = "clerk") {
	if (method === "clerk") {
		return {
			about:
				"With Google or email, on Kite's sign-in page. New here? The same button makes your account. Kite Cloud keeps only your account name.",
			button: "Sign in or create account",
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
