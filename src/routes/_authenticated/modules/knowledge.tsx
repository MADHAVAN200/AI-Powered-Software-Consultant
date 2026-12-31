import { createFileRoute } from '@tanstack/react-router';
import { StoredModule } from '@/components/stored-module';
export const Route = createFileRoute('/_authenticated/modules/knowledge')({
  component: () => <StoredModule module="knowledge" title="Knowledge Base" />,
});
