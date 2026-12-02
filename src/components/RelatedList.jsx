import React from 'react'
import { Plus } from 'lucide-react'
import { Card, CardHeader, CardBody } from './ui/Card'
import EmptyState from './ui/EmptyState'
import Button from './ui/Button'

export default function RelatedList({ title, icon, items, renderItem, emptyText, onAdd, addLabel }) {
  return (
    <Card>
      <CardHeader
        title={title}
        icon={icon}
        action={onAdd && <Button size="sm" variant="secondary" icon={Plus} onClick={onAdd}>{addLabel || 'Add'}</Button>}
      />
      <CardBody className={items?.length ? 'p-0' : ''}>
        {items?.length ? (
          <div className="divide-y divide-ink-100 dark:divide-white/10">
            {items.map((item, i) => <div key={i} className="px-5 py-3">{renderItem(item)}</div>)}
          </div>
        ) : (
          <EmptyState title={emptyText || 'Nothing here yet'} />
        )}
      </CardBody>
    </Card>
  )
}
