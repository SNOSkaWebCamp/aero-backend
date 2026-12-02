import { Link } from 'react-router-dom';
import { paths } from '../../routes';
import { Button } from '../ui/Button';

export function RouteMessage({ title, description }: { title: string; description: string }) {
  return (
    <section className="mx-auto max-w-[1200px] wrap-anywhere">
      <h1 className="mb-3 text-[2em] font-bold">{title}</h1>
      <p className="my-4 text-muted-foreground">{description}</p>
      <Button asChild variant="secondary"><Link to={paths.catalog}>В каталог</Link></Button>
    </section>
  );
}
