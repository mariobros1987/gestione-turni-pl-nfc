import { VercelRequest, VercelResponse } from '@vercel/node'
import { PrismaClient } from '@prisma/client'
import jwt from 'jsonwebtoken'

const prisma = new PrismaClient()
const JWT_SECRET = process.env.JWT_SECRET || 'gestione-turni-secret-key-2024'

function verifyToken(token: string): any {
  try {
    return jwt.verify(token, JWT_SECRET)
  } catch (error) {
    return null
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.setHeader('Access-Control-Allow-Credentials', 'true')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Metodo non supportato' })
  }

  const authHeader = req.headers.authorization
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null
  const token = bearerToken

  if (!token) {
    return res.status(401).json({ success: false, message: 'Token di autenticazione mancante' })
  }

  const decoded = verifyToken(token)
  if (!decoded) {
    return res.status(401).json({ success: false, message: 'Token non valido' })
  }

  const userId = (decoded as any).userId
  const email = (decoded as any).email

  let body: any = req.body
  if (typeof body === 'string') {
    try { body = JSON.parse(body) } catch (e) { body = {} }
  }
  const { timestamp, type } = body
  if (!timestamp || !type || !['entrata', 'uscita'].includes(type)) {
    return res.status(400).json({ success: false, message: 'Dati mancanti o non validi' })
  }

  try {
    // Recupera il profilo attivo
    const profile = await prisma.profile.findFirst({
      where: { userId, isActive: true },
      orderBy: { createdAt: 'desc' }
    })
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Profilo non trovato' })
    }
    // Assicurati che data sia un oggetto
    let data: any = profile.data
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      data = {}
    }
    let checkIns: any[] = Array.isArray((data as any).checkIns) ? (data as any).checkIns : []
    // Aggiungi il nuovo check-in
    checkIns.push({
      id: `nfc-${timestamp.replace(/[:.\-]/g, '')}-${type}`,
      timestamp,
      type
    })
    data.checkIns = checkIns
    // Salva il profilo aggiornato
    await prisma.profile.update({
      where: { userId_name: { userId, name: profile.name } },
      data: { data, updatedAt: new Date() }
    })
    return res.status(200).json({ success: true, message: 'Check-in registrato' })
  } catch (error) {
    console.error('❌ Errore check-in NFC:', error)
    return res.status(500).json({ success: false, message: 'Errore interno' })
  }
}
