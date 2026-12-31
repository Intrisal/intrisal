import Link from "next/link";
import { PlatformBackdrop } from "@/components/PlatformBackdrop";
import styles from "./not-found.module.css";

export const metadata = { title: "Page not found | Intrisal" };

export default function NotFound() {
  return (
    <main className={`platform-sky ${styles.page}`}>
      <PlatformBackdrop />
      <div className={styles.message}>
        <div className={styles.code}>404</div>
        <h1>Page not found</h1>
        <p>The link may be outdated or the address may have a typo.</p>
        <Link href="/" prefetch={false}><span aria-hidden="true">←</span> Back to Intrisal</Link>
      </div>
    </main>
  );
}
