/**
 * A message's state as a badge: new stands out (in the foreground's colour, not the brand's, which means "act here"),
 * read and archived recede.
 *
 * @module components/status-badge
 */

import { Badge } from '@raineworks/ui/components/badge';
import { MESSAGE_STATUS_LABELS, type MessageStatus } from '@raineworks/web-admin/lib/admin';

export function StatusBadge({ status }: { status: MessageStatus }) {
	if (status === 'new') return <Badge>{MESSAGE_STATUS_LABELS.new}</Badge>;
	return (
		<Badge variant="outline" className="text-muted-foreground">
			{MESSAGE_STATUS_LABELS[status]}
		</Badge>
	);
}
