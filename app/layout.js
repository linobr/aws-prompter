import './globals.css';

export const metadata = {
  title: 'AWS Prompter | Cloud-Cockpit',
  description: 'AWS-Infrastruktur im Überblick und ein Assistent für Fragen zum Betrieb.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="de-CH">
      <body>{children}</body>
    </html>
  );
}
