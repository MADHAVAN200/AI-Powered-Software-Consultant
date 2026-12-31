import { createFileRoute } from '@tanstack/react-router';
import { StoredModule } from '@/components/stored-module';

export const Route = createFileRoute('/_authenticated/modules/repository')({
  component: () => <StoredModule module="repository" title="Repository" />,
});
