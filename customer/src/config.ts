// Public connection details for Supabase.
// The publishable key is designed to be public (it ships inside the app);
// the database security rules decide what each signed-in user can see.
// Never put the secret key in this app.
export const SUPABASE_URL = "https://segbkjndkxqhzkdejxnj.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_OjXDeIGK_IFpVEUjT1SUyw_NL4qHD2p";

// The web dashboard's address, used for card checkout. Leave empty to hide
// "Pay by card". For a demo on your Wi-Fi, use your computer's address, for
// example "http://192.168.1.20:3000" while "npm run dev" runs in web/.
export const WEB_URL: string = "";
