import type { Metadata } from "next";
export const metadata: Metadata = { title: "Le Journal FAMAL", description: "Le rapport matinal des matières premières." };
export default function JournalLayout({ children }: { children: React.ReactNode }) { return children; }
