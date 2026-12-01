import { PanelSkeleton } from '@/components/skeleton';

export default function Loading() {
  return <PanelSkeleton chips={3} cards={3} h="h-24" />;
}
