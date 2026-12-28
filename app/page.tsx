import { ErrorBoundary } from '@/components/ErrorBoundary';
import { FirebaseProvider } from '@/components/FirebaseProvider';
import { StoreProvider } from '@/components/StoreProvider';
import { AppShell } from '@/components/AppShell';

export default function HomePage() {
  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <StoreProvider>
          <AppShell />
        </StoreProvider>
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
