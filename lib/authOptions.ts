/** Client-safe auth option labels (no Node crypto / server secrets). */

export const REFERRAL_COOKIE = "intrisal_ref";

export const HEAR_ABOUT_OPTIONS = [
  { value: "social_media", label: "Social media" },
  { value: "friends_family", label: "Friends and family" },
  { value: "other", label: "Other" },
] as const;

export type HearAbout = (typeof HEAR_ABOUT_OPTIONS)[number]["value"];

const REQUIRED_SIGNUP_FIELDS = new Map([
  ["Name is required.", "name"],
  ["Email is required.", "email address"],
  ["Password is required.", "password"],
]);

export function formatSignupErrors(errors: string[]) {
  const missing = errors.flatMap(error => REQUIRED_SIGNUP_FIELDS.get(error) ?? []);
  const source = errors.includes("Select how you heard about us.");
  const other = errors.filter(error => !REQUIRED_SIGNUP_FIELDS.has(error) && error !== "Select how you heard about us.");
  const fields = new Intl.ListFormat("en", { style: "long", type: "conjunction" }).format(missing);
  const required = fields
    ? `Please provide your ${fields}${source ? ", and select how you heard about us" : ""}.`
    : source ? "Please select how you heard about us." : "";
  return [required, ...other].filter(Boolean).join(" ");
}

export function validateSignupFields(input: {
  name?: string;
  email?: string;
  password?: string;
  hearAbout?: string;
  hearAboutOther?: string | null;
}) {
  const errors: Partial<Record<"name" | "email" | "password" | "hearAbout" | "hearAboutOther", string>> = {};
  if (!input.name?.trim()) errors.name = "Name is required.";
  if (!input.email?.trim()) errors.email = "Email is required.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) errors.email = "Enter a valid email address.";
  if (!input.password) errors.password = "Password is required.";
  else if (input.password.length < 8) errors.password = "Password must be at least 8 characters.";
  if (!HEAR_ABOUT_OPTIONS.some((option) => option.value === input.hearAbout)) {
    errors.hearAbout = "Select how you heard about us.";
  } else if (input.hearAbout === "other" && !input.hearAboutOther?.trim()) {
    errors.hearAboutOther = "Please tell us where you heard about Intrisal.";
  }
  return errors;
}
