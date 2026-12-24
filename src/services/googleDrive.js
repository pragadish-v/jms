// Google Drive backup client. The OAuth access token lives in memory only.
// It is never written to storage, Firestore, logs or a backup file.
// Scope drive.file lets the app create and read only files it created itself.

import { GoogleAuthProvider, reauthenticateWithPopup } from 'firebase/auth'
import { auth } from './firebase/firebase.js'
import { DRIVE_FILE_PREFIX } from '../utils/driveBackup.js'

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

// 50 minutes. Google access tokens normally last one hour; reconnect after this.
const TOKEN_LIFETIME_MS = 50 * 60 * 1000

let token = null // { accessToken, expiresAt, email } - memory only

function driveError(code) {
  const error = new Error(code)
  error.code = code
  return error
}

function tokenIsValid() {
  if (!token || !token.accessToken) return false
  if (Date.now() >= token.expiresAt) return false
  const currentEmail = auth && auth.currentUser && auth.currentUser.email
  if (currentEmail && token.email && currentEmail.toLowerCase() !== token.email.toLowerCase()) {
    return false
  }
  return true
}

export function driveConnectionState() {
  if (tokenIsValid()) return 'connected'
  return token ? 'expired' : 'disconnected'
}

export function hasValidDriveToken() {
  return tokenIsValid()
}

export function clearDriveToken() {
  token = null
}

// Ask the signed-in user for Google Drive access for files created by this app.
// reauthenticateWithPopup keeps the same account; another account is refused.
export async function requestDriveAccessToken() {
  if (!auth || !auth.currentUser) throw driveError('not-signed-in')
  const provider = new GoogleAuthProvider()
  provider.addScope(DRIVE_SCOPE)
  provider.setCustomParameters({ prompt: 'consent' })
  let result
  try {
    result = await reauthenticateWithPopup(auth.currentUser, provider)
  } catch (error) {
    const code = error && error.code ? String(error.code) : ''
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw driveError('cancelled')
    }
    if (code === 'auth/popup-blocked') throw driveError('popup-blocked')
    if (code === 'auth/user-mismatch') throw driveError('account-mismatch')
    if (code === 'auth/network-request-failed') throw driveError('offline')
    throw driveError('auth-failed')
  }
  const credential = GoogleAuthProvider.credentialFromResult(result)
  const accessToken = credential && credential.accessToken
  if (!accessToken) throw driveError('auth-failed')
  token = {
    accessToken,
    expiresAt: Date.now() + TOKEN_LIFETIME_MS,
    email: (result.user && result.user.email) || (auth.currentUser && auth.currentUser.email) || '',
  }
  return { email: token.email }
}

async function driveRequest(url, options = {}) {
  if (!tokenIsValid()) {
    if (token) {
      token = null
      throw driveError('token-expired')
    }
    throw driveError('not-connected')
  }
  const authorization = `Bearer ${token.accessToken}`
  let response
  try {
    response = await fetch(url, {
      method: options.method || 'GET',
      headers: {
        ...(options.headers || {}),
        Authorization: authorization,
      },
      body: options.body,
    })
  } catch {
    throw driveError(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'failed')
  }
  if (response.status === 401) {
    token = null
    throw driveError('token-expired')
  }
  if (response.status === 403) {
    // A disabled Drive API usually returns 403 with accessNotConfigured.
    let payload = null
    try {
      payload = await response.json()
    } catch {
      payload = null
    }
    const reason = payload && payload.error && Array.isArray(payload.error.errors) && payload.error.errors[0]
      ? String(payload.error.errors[0].reason || '')
      : ''
    const message = payload && payload.error && payload.error.message ? String(payload.error.message) : ''
    if (reason === 'accessNotConfigured' || /has not been used|is disabled/i.test(message)) {
      throw driveError('api-disabled')
    }
    throw driveError('permission')
  }
  if (response.status === 404) throw driveError('not-found')
  if (!response.ok) throw driveError('failed')
  return response
}

// Upload one backup JSON text to the user's Drive (My Drive root).
export async function uploadDriveBackup(filename, jsonText) {
  const boundary = `jms_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  const metadata = {
    name: filename,
    mimeType: 'application/json',
    description: 'JMS CAR SERVICE backup made by the app',
  }
  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: application/json\r\n\r\n' +
    `${jsonText}\r\n` +
    `--${boundary}--`
  const fields = encodeURIComponent('id,name,createdTime,size,webViewLink')
  const response = await driveRequest(
    `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${fields}`,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    },
  )
  return response.json()
}

// List backup files created by this app, newest first. With drive.file the
// query can return only files created by the app.
export async function listDriveBackups() {
  const query = `mimeType='application/json' and name contains '${DRIVE_FILE_PREFIX}' and trashed=false`
  const params = new URLSearchParams({
    q: query,
    orderBy: 'createdTime desc',
    pageSize: '30',
    spaces: 'drive',
    fields: 'files(id,name,createdTime,size,modifiedTime)',
  })
  const response = await driveRequest(`https://www.googleapis.com/drive/v3/files?${params.toString()}`)
  const data = await response.json()
  return Array.isArray(data.files) ? data.files : []
}

// Download the JSON text of one backup file.
export async function downloadDriveBackup(fileId) {
  if (!fileId) throw driveError('not-found')
  const response = await driveRequest(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
  )
  const text = await response.text()
  if (text.length > 50 * 1024 * 1024) throw driveError('too-big')
  return text
}
