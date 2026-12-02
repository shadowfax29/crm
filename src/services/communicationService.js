import { STORAGE_KEYS, listAll, create } from '../utils/storage'
import { genId } from '../utils/id'
import { nowIso } from '../utils/date'
import { getSessionUser } from '../utils/scope'

const KEY = STORAGE_KEYS.emailThreads

export const communicationService = {
  listForDeal: (dealId) =>
    listAll(KEY)
      .filter((m) => m.dealId === dealId)
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)),

  add: (data, actor) => {
    const user = actor || getSessionUser()
    const record = {
      id: genId('EML'),
      dealId: data.dealId,
      accountId: data.accountId || '',
      subject: data.subject || '',
      direction: data.direction || 'outbound',
      toEmail: data.toEmail || '',
      body: data.body || '',
      fromName: user?.name || '',
      fromUserId: user?.id || '',
      fromTeam: user?.team || '',
      createdAt: nowIso(),
    }
    create(KEY, record)
    return record
  },
}
