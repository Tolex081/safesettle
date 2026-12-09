import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { Navbar } from "@/components/layout/Navbar";
import { MotionProvider } from "@/components/providers/MotionProvider";
import { WalletContextProvider } from "@/components/providers/WalletContextProvider";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: {
    default: "SafeSettle",
    template: "%s · SafeSettle",
  },
  description:
    "Audit Solana wallet risk, understand your losses, and pay any USDC invoice with the tokens you already hold.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfbff" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0c1d" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The head script corrects data-theme before paint, so the server value may differ.
    <html lang="en" data-theme="light" suppressHydrationWarning className={`${archivo.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <div aria-hidden className="aurora print:hidden" />
        <MotionProvider>
          <WalletContextProvider>
            <Navbar />
            <div className="flex flex-1 flex-col">{children}</div>
          </WalletContextProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
