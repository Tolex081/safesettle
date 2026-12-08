import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { Navbar } from "@/components/layout/Navbar";
import { MotionProvider } from "@/components/providers/MotionProvider";
import { WalletContextProvider } from "@/components/providers/WalletContextProvider";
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
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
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
