import type { ReactNode } from 'react';
import Work from './work';

type AppProps = {
  title?: string;
  children?: ReactNode;
};

export default function App({ title = 'My React App', children }: AppProps) {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem' }}>
      <h1>{title}</h1>
      
      <section style={{ marginTop: '1.5rem' }}>
        {children ?? <Work />}
      </section>
    </main>
  );
}
