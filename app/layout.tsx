import "@fontsource-variable/inter";
import "leaflet/dist/leaflet.css";
import "./globals.css";

export const metadata = {
  title: "Commute · Halifax",
  description: "Explore Halifax Transit routes, live vehicles and departures.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-CA">
      <body>{children}</body>
    </html>
  );
}
