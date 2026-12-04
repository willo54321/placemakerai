'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { ArrowLeft, Check, Copy, Plug } from 'lucide-react'
import { toast } from 'sonner'
import { fetchJson } from '@/lib/fetch-json'
import { Spinner } from '@/components/Spinner'

interface Connection {
  id: string
  clientName: string | null
  redirectHost: string
  connectedBy: string
  connectedAt: string
  lastUsedAt: string | null
}

interface ConnectorPayload {
  url: string
  connections: Connection[]
}

function when(date: string) {
  return new Date(date).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function AdminConnectorPage() {
  const { data: session } = useSession()
  const queryClient = useQueryClient()
  const [copied, setCopied] = useState(false)

  const { data, isLoading, error } = useQuery<ConnectorPayload>({
    queryKey: ['admin-connector'],
    queryFn: () => fetchJson('/api/admin/connector'),
    enabled: !!session,
  })

  const disconnect = useMutation({
    mutationFn: (id: string) => fetchJson(`/api/admin/connector/${id}`, { method: 'DELETE' }),
    onSuccess: () => toast.success('Disconnected'),
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin-connector'] }),
  })

  if (session && session.user?.systemRole !== 'SUPER_ADMIN') {
    return (
      <div className="max-w-3xl mx-auto p-8 text-center text-slate-500">
        Super admin access required.
      </div>
    )
  }

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Could not copy. Select the address and copy it by hand.')
    }
  }

  return (
    <div className="max-w-5xl mx-auto p-6 lg:p-8">
      <div className="mb-8">
        <Link
          href="/projects"
          className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 mb-4"
        >
          <ArrowLeft size={16} />
          Back to projects
        </Link>
        <h1 className="text-2xl font-semibold text-slate-900 flex items-center gap-2.5">
          <Plug className="text-brand-600" size={24} />
          Claude connector
        </h1>
      </div>

      {isLoading && (
        <div className="flex justify-center py-16">
          <Spinner size="lg" />
        </div>
      )}
      {Boolean(error) && (
        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-3">Failed to load the connector.</p>
      )}

      {data && (
        <>
          <div className="card p-6 mb-8">
            <h2 className="font-semibold text-slate-900 mb-4">Connector address</h2>
            <div className="flex items-center gap-2 flex-wrap">
              <code className="text-sm bg-slate-100 text-slate-800 px-3 py-2 rounded-lg select-all break-all">
                {data.url}
              </code>
              <button onClick={() => copy(data.url)} className="btn-secondary flex items-center gap-1.5 text-sm">
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                {copied ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <ol className="mt-4 text-sm text-slate-600 list-decimal list-inside space-y-1">
              <li>In Claude, open Customize, then Connectors, and choose Add custom connector.</li>
              <li>Paste the address above and press Connect.</li>
              <li>Approve the request on the Placemaker page that opens.</li>
            </ol>
          </div>

          <div className="card p-6">
            <h2 className="font-semibold text-slate-900 mb-4">Connections</h2>
            {data.connections.length === 0 ? (
              <p className="text-sm text-slate-400">Nothing is connected.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-400 uppercase tracking-wide">
                    <th className="pb-2 font-medium">App</th>
                    <th className="pb-2 font-medium">Connected by</th>
                    <th className="pb-2 font-medium">Connected</th>
                    <th className="pb-2 font-medium">Last used</th>
                    <th className="pb-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.connections.map(connection => (
                    <tr key={connection.id}>
                      <td className="py-2.5 text-slate-700">
                        {connection.clientName ?? 'Claude'}
                        <span className="text-slate-400"> · {connection.redirectHost}</span>
                      </td>
                      <td className="py-2.5 text-slate-700">{connection.connectedBy}</td>
                      <td className="py-2.5 text-slate-700">{when(connection.connectedAt)}</td>
                      <td className="py-2.5 text-slate-700">
                        {connection.lastUsedAt ? when(connection.lastUsedAt) : 'Never'}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          onClick={() => {
                            if (confirm('Disconnect Claude? It will have to be connected and approved again.')) {
                              disconnect.mutate(connection.id)
                            }
                          }}
                          disabled={disconnect.isPending}
                          className="text-sm font-medium text-red-600 hover:text-red-700 disabled:opacity-50"
                        >
                          Disconnect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  )
}
