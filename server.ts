import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';

dotenv.config();

type UserRole = 'admin' | 'staff' | 'driver' | 'client';

interface StoredUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  passwordHash: string;
  linkedProfileId?: string;
  createdAt: string;
}

interface StaffProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'staff' | 'driver';
  hourlyRate: number;
  overtimeMultiplier: number;
  regularWeeklyCap: number;
  vehiclePlate?: string;
  vehicleModel?: string;
  status: 'active' | 'on_shift' | 'off_duty';
}

interface ClientSite {
  id: string;
  name: string;
  clientName: string;
  clientEmail: string;
  address: string;
  lat: number;
  lng: number;
  geofenceRadiusM: number;
  serviceTier: string;
}

interface WeeklyShift {
  id: string;
  weekStart: string;
  date: string;
  dayLabel: string;
  staffId: string;
  staffName: string;
  staffRole: 'staff' | 'driver';
  siteId: string;
  siteName: string;
  siteAddress: string;
  siteLat: number;
  siteLng: number;
  startTime: string;
  endTime: string;
  scheduledHours: number;
  actualHours: number;
  status: 'scheduled' | 'checked_in' | 'completed' | 'missed' | 'alert';
  notes?: string;
}

interface CheckInRecord {
  id: string;
  shiftId: string;
  staffId: string;
  staffName: string;
  siteId: string;
  siteName: string;
  action: 'check_in' | 'check_out';
  timestamp: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  verifiedOnSite: boolean;
  geofenceRadiusM: number;
  gpsSource: 'device_gps' | 'site_simulator';
}

interface RouteBreadcrumb {
  lat: number;
  lng: number;
  timestamp: string;
  speedKmh: number;
  heading: number;
  stopLabel?: string;
}

interface DriverRoute {
  id: string;
  driverId: string;
  driverName: string;
  vehiclePlate: string;
  vehicleModel: string;
  date: string;
  status: 'active' | 'completed' | 'scheduled';
  totalKm: number;
  stops: {
    siteId: string;
    siteName: string;
    address: string;
    lat: number;
    lng: number;
    eta: string;
    arrivedAt?: string;
    status: 'completed' | 'en_route' | 'pending';
  }[];
  breadcrumbs: RouteBreadcrumb[];
}

interface VehicleKmLog {
  id: string;
  driverId: string;
  driverName: string;
  vehiclePlate: string;
  date: string;
  startKm: number;
  endKm: number;
  distanceKm: number;
  ratePerKm: number;
  reimbursementAmount: number;
  routeSummary: string;
  status: 'pending' | 'approved' | 'reimbursed';
  createdAt: string;
}

type LaborLawPreset = 'flsa_weekly' | 'daily_weekly_ca' | 'custom';

interface LaborLawConfig {
  preset: LaborLawPreset;
  label: string;
  weeklyRegularCap: number;
  dailyOvertimeThreshold: number | null;
  overtimeMultiplier: number;
  dailyDoubleTimeThreshold: number | null;
  doubleTimeMultiplier: number;
}

interface PayrollRecord {
  id: string;
  periodLabel: string;
  weekStart: string;
  laborLawLabel: string;
  staffId: string;
  staffName: string;
  role: 'staff' | 'driver';
  regularHours: number;
  overtimeHours: number;
  doubleTimeHours: number;
  hourlyRate: number;
  regularPay: number;
  overtimePay: number;
  doubleTimePay: number;
  tipsEarned: number;
  travelReimbursement: number;
  grossPay: number;
  verifiedGpsShifts: number;
  totalShifts: number;
  gpsAlertCount: number;
  status: 'draft' | 'approved' | 'processed';
  generatedAt: string;
}

interface ServiceHistoryItem {
  id: string;
  siteId: string;
  siteName: string;
  date: string;
  crewNames: string[];
  checkInTime: string;
  checkOutTime: string;
  verifiedGps: boolean;
  tasksCompleted: string[];
  supervisorNote: string;
  feedbackId?: string;
}

interface ClientFeedback {
  id: string;
  serviceId: string;
  siteId: string;
  siteName: string;
  clientName: string;
  staffId: string;
  staffName: string;
  rating: number;
  comment: string;
  tipAmount: number;
  createdAt: string;
}

interface AppNotification {
  id: string;
  title: string;
  message: string;
  category: 'schedule_update' | 'location_alert' | 'payroll' | 'client_feedback';
  priority: 'urgent' | 'normal';
  targetRole: UserRole | 'all';
  targetUserId?: string;
  createdAt: string;
  readBy: string[];
}

interface VaultDocumentInternal {
  id: string;
  title: string;
  fileName: string;
  storageFileName: string;
  mimeType: string;
  sizeBytes: number;
  category:
    | 'employee_id'
    | 'driver_license'
    | 'vehicle_insurance'
    | 'payroll_archive'
    | 'site_compliance'
    | 'tax_form';
  ownerName: string;
  ownerId: string;
  year: number;
  quarter: string;
  uploadedBy: string;
  uploadedAt: string;
  encryptionAlgorithm: 'AES-256-GCM';
  sha256Digest: string;
  ivHex: string;
  authTagHex: string;
}

interface DatabaseSchema {
  users: StoredUser[];
  staff: StaffProfile[];
  sites: ClientSite[];
  shifts: WeeklyShift[];
  checkIns: CheckInRecord[];
  routes: DriverRoute[];
  kmLogs: VehicleKmLog[];
  payroll: PayrollRecord[];
  serviceHistory: ServiceHistoryItem[];
  feedback: ClientFeedback[];
  notifications: AppNotification[];
  documents: VaultDocumentInternal[];
}

interface AuthedRequest extends Request {
  user?: {
    id: string;
    email: string;
    name: string;
    role: UserRole;
    linkedProfileId?: string;
  };
}

const PORT = 3000;
const REIMBURSEMENT_RATE_PER_KM = 0.67;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const VAULT_DIR = path.resolve(DATA_DIR, 'vault');
const DB_PATH = path.resolve(DATA_DIR, 'jab_db.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(VAULT_DIR, { recursive: true });

// Signing & encryption keys held strictly in memory / process.env (never written to disk)
const SESSION_SIGNING_KEY = process.env.SESSION_SECRET
  ? crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest()
  : crypto.randomBytes(32);

const FALLBACK_VAULT_KEY = crypto.randomBytes(32);
const VAULT_KEY = process.env.VAULT_ENCRYPTION_KEY
  ? crypto.createHash('sha256').update(process.env.VAULT_ENCRYPTION_KEY).digest()
  : FALLBACK_VAULT_KEY;

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(payload: {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  linkedProfileId?: string;
}): string {
  const data = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const encoded = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string) {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  if (!timingSafeStringEqual(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return {
      id: String(parsed.id),
      email: String(parsed.email),
      name: String(parsed.name),
      role: parsed.role as UserRole,
      linkedProfileId: parsed.linkedProfileId ? String(parsed.linkedProfileId) : undefined,
    };
  } catch {
    return null;
  }
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function encryptAndSaveBuffer(buffer: Buffer, storageFileName: string) {
  const safeName = storageFileName.replace(/[^a-zA-Z0-9._-]/g, '');
  const resolved = path.resolve(VAULT_DIR, safeName);
  if (!resolved.startsWith(VAULT_DIR + path.sep)) {
    throw new Error('Invalid vault path');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', VAULT_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const sha256Digest = crypto.createHash('sha256').update(buffer).digest('hex');
  fs.writeFileSync(resolved, encrypted);
  return {
    storageFileName: safeName,
    ivHex: iv.toString('hex'),
    authTagHex: authTag.toString('hex'),
    sha256Digest,
  };
}

function decryptVaultBuffer(doc: VaultDocumentInternal): Buffer {
  const safeName = doc.storageFileName.replace(/[^a-zA-Z0-9._-]/g, '');
  const resolved = path.resolve(VAULT_DIR, safeName);
  if (!resolved.startsWith(VAULT_DIR + path.sep)) {
    throw new Error('Invalid vault path');
  }
  const encrypted = fs.readFileSync(resolved);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    VAULT_KEY,
    Buffer.from(doc.ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(doc.authTagHex, 'hex'));
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

function getCurrentMondayIso(): string {
  const now = new Date();
  const day = now.getDay();
  const diffToMon = (day === 0 ? -6 : 1) - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMon);
  return monday.toISOString().slice(0, 10);
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function createSeedDatabase(): DatabaseSchema {
  const weekStart = getCurrentMondayIso();
  const todayIso = new Date().toISOString().slice(0, 10);

  const staff: StaffProfile[] = [
    {
      id: 'stf-maya',
      name: 'Maya Alvarez',
      email: 'maya.alvarez@jabcleaning.example',
      phone: '(512) 555-0142',
      role: 'staff',
      hourlyRate: 24,
      overtimeMultiplier: 1.5,
      regularWeeklyCap: 40,
      status: 'on_shift',
    },
    {
      id: 'stf-darius',
      name: 'Darius Brooks',
      email: 'darius.brooks@jabcleaning.example',
      phone: '(512) 555-0189',
      role: 'staff',
      hourlyRate: 22.5,
      overtimeMultiplier: 1.5,
      regularWeeklyCap: 40,
      status: 'on_shift',
    },
    {
      id: 'stf-elena',
      name: 'Elena Vance',
      email: 'elena.vance@jabcleaning.example',
      phone: '(512) 555-0164',
      role: 'staff',
      hourlyRate: 25,
      overtimeMultiplier: 1.5,
      regularWeeklyCap: 40,
      status: 'active',
    },
    {
      id: 'drv-carlos',
      name: 'Carlos Mendez',
      email: 'carlos.mendez@jabcleaning.example',
      phone: '(512) 555-0121',
      role: 'driver',
      hourlyRate: 26,
      overtimeMultiplier: 1.5,
      regularWeeklyCap: 40,
      vehiclePlate: 'TX-JAB-408',
      vehicleModel: 'Ford Transit Connect Van',
      status: 'on_shift',
    },
    {
      id: 'drv-nadia',
      name: 'Nadia Okafor',
      email: 'nadia.okafor@jabcleaning.example',
      phone: '(512) 555-0197',
      role: 'driver',
      hourlyRate: 25.5,
      overtimeMultiplier: 1.5,
      regularWeeklyCap: 40,
      vehiclePlate: 'TX-JAB-712',
      vehicleModel: 'Toyota Sienna Hybrid Fleet',
      status: 'active',
    },
  ];

  const sites: ClientSite[] = [
    {
      id: 'site-congress',
      name: 'Congress Ave Medical Pavilion',
      clientName: 'Brazos Health Partners',
      clientEmail: 'facilities@brazoshealth.example',
      address: '401 Congress Ave, Austin, TX 78701',
      lat: 30.2666,
      lng: -97.7438,
      geofenceRadiusM: 180,
      serviceTier: 'Sanitization & Clinical Deep Clean',
    },
    {
      id: 'site-domain',
      name: 'Domain Northside Tech Suites',
      clientName: 'Northside Holdings LLC',
      clientEmail: 'ops@northsideholdings.example',
      address: '11700 Rock Rose Ave, Austin, TX 78758',
      lat: 30.4021,
      lng: -97.7253,
      geofenceRadiusM: 200,
      serviceTier: 'Executive Office & Glass Care',
    },
    {
      id: 'site-south',
      name: 'South Lamar Boutique Lofts',
      clientName: 'Lamar Hospitality Group',
      clientEmail: 'manager@lamarlofts.example',
      address: '1509 S Lamar Blvd, Austin, TX 78704',
      lat: 30.2517,
      lng: -97.7641,
      geofenceRadiusM: 150,
      serviceTier: 'Turnover & Lobby Detail',
    },
    {
      id: 'site-mueller',
      name: 'Mueller Innovation Hub',
      clientName: 'Mueller Civic Partners',
      clientEmail: 'admin@muellercivic.example',
      address: '1900 Aldrich St, Austin, TX 78723',
      lat: 30.2974,
      lng: -97.7047,
      geofenceRadiusM: 180,
      serviceTier: 'Nightly Commercial Maintenance',
    },
  ];

  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const shifts: WeeklyShift[] = [
    {
      id: 'shf-1',
      weekStart,
      date: addDaysIso(weekStart, 0),
      dayLabel: dayNames[0],
      staffId: 'stf-maya',
      staffName: 'Maya Alvarez',
      staffRole: 'staff',
      siteId: 'site-congress',
      siteName: 'Congress Ave Medical Pavilion',
      siteAddress: '401 Congress Ave, Austin, TX 78701',
      siteLat: 30.2666,
      siteLng: -97.7438,
      startTime: '07:00',
      endTime: '16:00',
      scheduledHours: 9,
      actualHours: 9.25,
      status: 'completed',
    },
    {
      id: 'shf-2',
      weekStart,
      date: addDaysIso(weekStart, 1),
      dayLabel: dayNames[1],
      staffId: 'stf-maya',
      staffName: 'Maya Alvarez',
      staffRole: 'staff',
      siteId: 'site-congress',
      siteName: 'Congress Ave Medical Pavilion',
      siteAddress: '401 Congress Ave, Austin, TX 78701',
      siteLat: 30.2666,
      siteLng: -97.7438,
      startTime: '07:00',
      endTime: '16:00',
      scheduledHours: 9,
      actualHours: 9.5,
      status: 'completed',
    },
    {
      id: 'shf-3',
      weekStart,
      date: addDaysIso(weekStart, 2),
      dayLabel: dayNames[2],
      staffId: 'stf-maya',
      staffName: 'Maya Alvarez',
      staffRole: 'staff',
      siteId: 'site-domain',
      siteName: 'Domain Northside Tech Suites',
      siteAddress: '11700 Rock Rose Ave, Austin, TX 78758',
      siteLat: 30.4021,
      siteLng: -97.7253,
      startTime: '07:00',
      endTime: '16:30',
      scheduledHours: 9.5,
      actualHours: 9.5,
      status: 'completed',
    },
    {
      id: 'shf-4',
      weekStart,
      date: addDaysIso(weekStart, 3),
      dayLabel: dayNames[3],
      staffId: 'stf-maya',
      staffName: 'Maya Alvarez',
      staffRole: 'staff',
      siteId: 'site-congress',
      siteName: 'Congress Ave Medical Pavilion',
      siteAddress: '401 Congress Ave, Austin, TX 78701',
      siteLat: 30.2666,
      siteLng: -97.7438,
      startTime: '07:00',
      endTime: '16:00',
      scheduledHours: 9,
      actualHours: 9,
      status: 'completed',
    },
    {
      id: 'shf-5',
      weekStart,
      date: addDaysIso(weekStart, 4),
      dayLabel: dayNames[4],
      staffId: 'stf-maya',
      staffName: 'Maya Alvarez',
      staffRole: 'staff',
      siteId: 'site-south',
      siteName: 'South Lamar Boutique Lofts',
      siteAddress: '1509 S Lamar Blvd, Austin, TX 78704',
      siteLat: 30.2517,
      siteLng: -97.7641,
      startTime: '08:00',
      endTime: '16:30',
      scheduledHours: 8.5,
      actualHours: 8.5,
      status: 'checked_in',
      notes: 'Overtime shift (>40h weekly cap)',
    },
    {
      id: 'shf-6',
      weekStart,
      date: addDaysIso(weekStart, 0),
      dayLabel: dayNames[0],
      staffId: 'stf-darius',
      staffName: 'Darius Brooks',
      staffRole: 'staff',
      siteId: 'site-domain',
      siteName: 'Domain Northside Tech Suites',
      siteAddress: '11700 Rock Rose Ave, Austin, TX 78758',
      siteLat: 30.4021,
      siteLng: -97.7253,
      startTime: '08:00',
      endTime: '16:00',
      scheduledHours: 8,
      actualHours: 8,
      status: 'completed',
    },
    {
      id: 'shf-7',
      weekStart,
      date: addDaysIso(weekStart, 2),
      dayLabel: dayNames[2],
      staffId: 'stf-darius',
      staffName: 'Darius Brooks',
      staffRole: 'staff',
      siteId: 'site-mueller',
      siteName: 'Mueller Innovation Hub',
      siteAddress: '1900 Aldrich St, Austin, TX 78723',
      siteLat: 30.2974,
      siteLng: -97.7047,
      startTime: '09:00',
      endTime: '17:00',
      scheduledHours: 8,
      actualHours: 8,
      status: 'completed',
    },
    {
      id: 'shf-8',
      weekStart,
      date: addDaysIso(weekStart, 4),
      dayLabel: dayNames[4],
      staffId: 'stf-darius',
      staffName: 'Darius Brooks',
      staffRole: 'staff',
      siteId: 'site-mueller',
      siteName: 'Mueller Innovation Hub',
      siteAddress: '1900 Aldrich St, Austin, TX 78723',
      siteLat: 30.2974,
      siteLng: -97.7047,
      startTime: '08:00',
      endTime: '16:00',
      scheduledHours: 8,
      actualHours: 8,
      status: 'checked_in',
    },
    {
      id: 'shf-9',
      weekStart,
      date: addDaysIso(weekStart, 3),
      dayLabel: dayNames[3],
      staffId: 'stf-elena',
      staffName: 'Elena Vance',
      staffRole: 'staff',
      siteId: 'site-south',
      siteName: 'South Lamar Boutique Lofts',
      siteAddress: '1509 S Lamar Blvd, Austin, TX 78704',
      siteLat: 30.2517,
      siteLng: -97.7641,
      startTime: '10:00',
      endTime: '18:00',
      scheduledHours: 8,
      actualHours: 8.5,
      status: 'completed',
    },
    {
      id: 'shf-10',
      weekStart,
      date: addDaysIso(weekStart, 5),
      dayLabel: dayNames[5],
      staffId: 'stf-elena',
      staffName: 'Elena Vance',
      staffRole: 'staff',
      siteId: 'site-congress',
      siteName: 'Congress Ave Medical Pavilion',
      siteAddress: '401 Congress Ave, Austin, TX 78701',
      siteLat: 30.2666,
      siteLng: -97.7438,
      startTime: '08:00',
      endTime: '14:00',
      scheduledHours: 6,
      actualHours: 0,
      status: 'scheduled',
    },
    {
      id: 'shf-11',
      weekStart,
      date: addDaysIso(weekStart, 4),
      dayLabel: dayNames[4],
      staffId: 'drv-carlos',
      staffName: 'Carlos Mendez',
      staffRole: 'driver',
      siteId: 'site-congress',
      siteName: 'Full-Day Supply & Crew Loop',
      siteAddress: '401 Congress Ave, Austin, TX 78701',
      siteLat: 30.2666,
      siteLng: -97.7438,
      startTime: '06:30',
      endTime: '16:30',
      scheduledHours: 10,
      actualHours: 9.5,
      status: 'checked_in',
    },
    {
      id: 'shf-12',
      weekStart,
      date: addDaysIso(weekStart, 0),
      dayLabel: dayNames[0],
      staffId: 'drv-carlos',
      staffName: 'Carlos Mendez',
      staffRole: 'driver',
      siteId: 'site-domain',
      siteName: 'North-South Equipment Shuttle',
      siteAddress: '11700 Rock Rose Ave, Austin, TX 78758',
      siteLat: 30.4021,
      siteLng: -97.7253,
      startTime: '06:30',
      endTime: '15:30',
      scheduledHours: 9,
      actualHours: 9,
      status: 'completed',
    },
  ];

  const checkIns: CheckInRecord[] = [
    {
      id: 'chk-1',
      shiftId: 'shf-5',
      staffId: 'stf-maya',
      staffName: 'Maya Alvarez',
      siteId: 'site-south',
      siteName: 'South Lamar Boutique Lofts',
      action: 'check_in',
      timestamp: new Date(Date.now() - 1000 * 60 * 145).toISOString(),
      lat: 30.2519,
      lng: -97.764,
      distanceMeters: 24,
      verifiedOnSite: true,
      geofenceRadiusM: 150,
      gpsSource: 'device_gps',
    },
    {
      id: 'chk-2',
      shiftId: 'shf-8',
      staffId: 'stf-darius',
      staffName: 'Darius Brooks',
      siteId: 'site-mueller',
      siteName: 'Mueller Innovation Hub',
      action: 'check_in',
      timestamp: new Date(Date.now() - 1000 * 60 * 110).toISOString(),
      lat: 30.2998,
      lng: -97.7072,
      distanceMeters: 358,
      verifiedOnSite: false,
      geofenceRadiusM: 180,
      gpsSource: 'device_gps',
    },
    {
      id: 'chk-3',
      shiftId: 'shf-11',
      staffId: 'drv-carlos',
      staffName: 'Carlos Mendez',
      siteId: 'site-congress',
      siteName: 'Congress Ave Medical Pavilion',
      action: 'check_in',
      timestamp: new Date(Date.now() - 1000 * 60 * 210).toISOString(),
      lat: 30.2665,
      lng: -97.7439,
      distanceMeters: 15,
      verifiedOnSite: true,
      geofenceRadiusM: 180,
      gpsSource: 'device_gps',
    },
  ];

  const routes: DriverRoute[] = [
    {
      id: 'rte-carlos-today',
      driverId: 'drv-carlos',
      driverName: 'Carlos Mendez',
      vehiclePlate: 'TX-JAB-408',
      vehicleModel: 'Ford Transit Connect Van',
      date: todayIso,
      status: 'active',
      totalKm: 42.6,
      stops: [
        {
          siteId: 'site-congress',
          siteName: 'Congress Ave Medical Pavilion',
          address: '401 Congress Ave, Austin, TX 78701',
          lat: 30.2666,
          lng: -97.7438,
          eta: '07:05',
          arrivedAt: '07:02',
          status: 'completed',
        },
        {
          siteId: 'site-south',
          siteName: 'South Lamar Boutique Lofts',
          address: '1509 S Lamar Blvd, Austin, TX 78704',
          lat: 30.2517,
          lng: -97.7641,
          eta: '08:15',
          arrivedAt: '08:12',
          status: 'completed',
        },
        {
          siteId: 'site-mueller',
          siteName: 'Mueller Innovation Hub',
          address: '1900 Aldrich St, Austin, TX 78723',
          lat: 30.2974,
          lng: -97.7047,
          eta: '10:30',
          arrivedAt: '10:28',
          status: 'completed',
        },
        {
          siteId: 'site-domain',
          siteName: 'Domain Northside Tech Suites',
          address: '11700 Rock Rose Ave, Austin, TX 78758',
          lat: 30.4021,
          lng: -97.7253,
          eta: '13:45',
          status: 'en_route',
        },
      ],
      breadcrumbs: [
        {
          lat: 30.2666,
          lng: -97.7438,
          timestamp: new Date(Date.now() - 1000 * 60 * 240).toISOString(),
          speedKmh: 0,
          heading: 220,
          stopLabel: 'Depot / Congress Ave Start',
        },
        {
          lat: 30.2591,
          lng: -97.7525,
          timestamp: new Date(Date.now() - 1000 * 60 * 210).toISOString(),
          speedKmh: 44,
          heading: 228,
        },
        {
          lat: 30.2517,
          lng: -97.7641,
          timestamp: new Date(Date.now() - 1000 * 60 * 185).toISOString(),
          speedKmh: 0,
          heading: 40,
          stopLabel: 'South Lamar Boutique Lofts Drop-off',
        },
        {
          lat: 30.2738,
          lng: -97.7342,
          timestamp: new Date(Date.now() - 1000 * 60 * 130).toISOString(),
          speedKmh: 58,
          heading: 38,
        },
        {
          lat: 30.2974,
          lng: -97.7047,
          timestamp: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
          speedKmh: 0,
          heading: 350,
          stopLabel: 'Mueller Innovation Hub Supply Run',
        },
        {
          lat: 30.3358,
          lng: -97.7165,
          timestamp: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
          speedKmh: 62,
          heading: 342,
        },
        {
          lat: 30.3694,
          lng: -97.7219,
          timestamp: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
          speedKmh: 51,
          heading: 348,
          stopLabel: 'En route to Domain Northside',
        },
      ],
    },
    {
      id: 'rte-nadia-today',
      driverId: 'drv-nadia',
      driverName: 'Nadia Okafor',
      vehiclePlate: 'TX-JAB-712',
      vehicleModel: 'Toyota Sienna Hybrid Fleet',
      date: todayIso,
      status: 'completed',
      totalKm: 28.4,
      stops: [
        {
          siteId: 'site-domain',
          siteName: 'Domain Northside Tech Suites',
          address: '11700 Rock Rose Ave, Austin, TX 78758',
          lat: 30.4021,
          lng: -97.7253,
          eta: '07:30',
          arrivedAt: '07:28',
          status: 'completed',
        },
        {
          siteId: 'site-mueller',
          siteName: 'Mueller Innovation Hub',
          address: '1900 Aldrich St, Austin, TX 78723',
          lat: 30.2974,
          lng: -97.7047,
          eta: '09:15',
          arrivedAt: '09:10',
          status: 'completed',
        },
      ],
      breadcrumbs: [
        {
          lat: 30.4021,
          lng: -97.7253,
          timestamp: new Date(Date.now() - 1000 * 60 * 280).toISOString(),
          speedKmh: 0,
          heading: 165,
          stopLabel: 'Domain Northside Check-in',
        },
        {
          lat: 30.3512,
          lng: -97.7162,
          timestamp: new Date(Date.now() - 1000 * 60 * 240).toISOString(),
          speedKmh: 64,
          heading: 162,
        },
        {
          lat: 30.2974,
          lng: -97.7047,
          timestamp: new Date(Date.now() - 1000 * 60 * 200).toISOString(),
          speedKmh: 0,
          heading: 180,
          stopLabel: 'Mueller Innovation Hub Complete',
        },
      ],
    },
  ];

  const kmLogs: VehicleKmLog[] = [
    {
      id: 'km-1',
      driverId: 'drv-carlos',
      driverName: 'Carlos Mendez',
      vehiclePlate: 'TX-JAB-408',
      date: addDaysIso(weekStart, 0),
      startKm: 48210,
      endKm: 48274,
      distanceKm: 64,
      ratePerKm: REIMBURSEMENT_RATE_PER_KM,
      reimbursementAmount: Number((64 * REIMBURSEMENT_RATE_PER_KM).toFixed(2)),
      routeSummary: 'Congress Ave -> Domain Northside -> Depot',
      status: 'approved',
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
    },
    {
      id: 'km-2',
      driverId: 'drv-carlos',
      driverName: 'Carlos Mendez',
      vehiclePlate: 'TX-JAB-408',
      date: todayIso,
      startKm: 48274,
      endKm: 48317,
      distanceKm: 43,
      ratePerKm: REIMBURSEMENT_RATE_PER_KM,
      reimbursementAmount: Number((43 * REIMBURSEMENT_RATE_PER_KM).toFixed(2)),
      routeSummary: 'Congress -> South Lamar -> Mueller -> Domain Loop',
      status: 'pending',
      createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    },
    {
      id: 'km-3',
      driverId: 'drv-nadia',
      driverName: 'Nadia Okafor',
      vehiclePlate: 'TX-JAB-712',
      date: todayIso,
      startKm: 21450,
      endKm: 21479,
      distanceKm: 29,
      ratePerKm: REIMBURSEMENT_RATE_PER_KM,
      reimbursementAmount: Number((29 * REIMBURSEMENT_RATE_PER_KM).toFixed(2)),
      routeSummary: 'Domain Northside -> Mueller Innovation Hub',
      status: 'approved',
      createdAt: new Date(Date.now() - 1000 * 60 * 150).toISOString(),
    },
  ];

  const serviceHistory: ServiceHistoryItem[] = [
    {
      id: 'srv-101',
      siteId: 'site-congress',
      siteName: 'Congress Ave Medical Pavilion',
      date: addDaysIso(weekStart, 1),
      crewNames: ['Maya Alvarez'],
      checkInTime: '07:01',
      checkOutTime: '16:31',
      verifiedGps: true,
      tasksCompleted: [
        'Clinical waiting suite electrostatic disinfection',
        'Exam rooms 1-14 medical-grade floor scrub',
        'Restroom sanitation & consumables restock',
      ],
      supervisorNote: 'All suites passed ATP swab audit prior to 08:30 clinic opening.',
      feedbackId: 'fb-1',
    },
    {
      id: 'srv-102',
      siteId: 'site-domain',
      siteName: 'Domain Northside Tech Suites',
      date: addDaysIso(weekStart, 2),
      crewNames: ['Maya Alvarez', 'Darius Brooks'],
      checkInTime: '07:03',
      checkOutTime: '16:30',
      verifiedGps: true,
      tasksCompleted: [
        'Executive glass conference partitions & lobbies',
        'Kitchenette deep degrease & espresso station polish',
        'HEPA vacuuming across 3rd & 4th floor wings',
      ],
      supervisorNote: 'Zero punch-list items; client requested additional weekend detail.',
      feedbackId: 'fb-2',
    },
    {
      id: 'srv-103',
      siteId: 'site-south',
      siteName: 'South Lamar Boutique Lofts',
      date: addDaysIso(weekStart, 3),
      crewNames: ['Elena Vance'],
      checkInTime: '09:58',
      checkOutTime: '18:28',
      verifiedGps: true,
      tasksCompleted: [
        '8 boutique suite turnovers & linen staging',
        'Lobby terrazzo buffing & brass fixture polish',
      ],
      supervisorNote: 'Completed 30 mins early with extra balcony glass detailing.',
    },
  ];

  const feedback: ClientFeedback[] = [
    {
      id: 'fb-1',
      serviceId: 'srv-101',
      siteId: 'site-congress',
      siteName: 'Congress Ave Medical Pavilion',
      clientName: 'Brazos Health Partners',
      staffId: 'stf-maya',
      staffName: 'Maya Alvarez',
      rating: 5,
      comment: 'Immaculate sanitization across all exam suites. Our morning physicians noticed immediately.',
      tipAmount: 45,
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 36).toISOString(),
    },
    {
      id: 'fb-2',
      serviceId: 'srv-102',
      siteId: 'site-domain',
      siteName: 'Domain Northside Tech Suites',
      clientName: 'Northside Holdings LLC',
      staffId: 'stf-darius',
      staffName: 'Darius Brooks',
      rating: 5,
      comment: 'Conference glass and common kitchens look spotless ahead of our board meeting.',
      tipAmount: 30,
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString(),
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'ntf-1',
      title: 'Location Alert: Check-in Outside Geofence',
      message:
        'Darius Brooks checked in 358m from Mueller Innovation Hub (geofence limit: 180m). Review shift verification.',
      category: 'location_alert',
      priority: 'urgent',
      targetRole: 'admin',
      createdAt: new Date(Date.now() - 1000 * 60 * 110).toISOString(),
      readBy: [],
    },
    {
      id: 'ntf-2',
      title: 'Overtime Threshold Reached',
      message:
        'Maya Alvarez has logged 45.25 hours this week (5.25h overtime at 1.5x rate).',
      category: 'payroll',
      priority: 'normal',
      targetRole: 'admin',
      createdAt: new Date(Date.now() - 1000 * 60 * 65).toISOString(),
      readBy: [],
    },
    {
      id: 'ntf-3',
      title: 'Urgent Schedule Update: Saturday Detail',
      message:
        'Congress Ave Medical Pavilion added a 08:00-14:00 weekend disinfection shift for Elena Vance.',
      category: 'schedule_update',
      priority: 'urgent',
      targetRole: 'all',
      createdAt: new Date(Date.now() - 1000 * 60 * 40).toISOString(),
      readBy: [],
    },
    {
      id: 'ntf-4',
      title: 'Client Tip & 5-Star Feedback Received',
      message:
        'Brazos Health Partners rated Congress Ave Medical Pavilion 5/5 and added a $45.00 tip for Maya Alvarez.',
      category: 'client_feedback',
      priority: 'normal',
      targetRole: 'all',
      createdAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
      readBy: [],
    },
  ];

  const sampleDoc1 = Buffer.from(
    'JAB Cleaning Service LLC\nCertified Payroll Ledger Archive - Q3 2026\nGross Wages: $48,920.00 | Overtime: $3,410.50 | Fleet Reimbursements: $1,124.26\nVerified by HR Compliance\n',
    'utf8'
  );
  const enc1 = encryptAndSaveBuffer(sampleDoc1, 'seed-payroll-q3-2026.enc');

  const sampleDoc2 = Buffer.from(
    'JAB Cleaning Service LLC\nCommercial Fleet Insurance Certificate\nPolicy #: JAB-FLT-2026-8841\nVehicles Covered: TX-JAB-408 (Ford Transit Connect), TX-JAB-712 (Toyota Sienna Hybrid)\nStatus: Active Through Dec 2027\n',
    'utf8'
  );
  const enc2 = encryptAndSaveBuffer(sampleDoc2, 'seed-fleet-insurance-2026.enc');

  const sampleDoc3 = Buffer.from(
    'JAB Cleaning Service LLC\nOSHA Bloodborne & Clinical Sanitization Credential\nEmployee: Maya Alvarez (stf-maya)\nIssued: 2025-09-14 | Renewal: 2027-09-14\n',
    'utf8'
  );
  const enc3 = encryptAndSaveBuffer(sampleDoc3, 'seed-osha-maya-2025.enc');

  const documents: VaultDocumentInternal[] = [
    {
      id: 'doc-seed-1',
      title: 'Q3 2026 Certified Payroll Archive',
      fileName: 'jab-payroll-ledger-q3-2026.txt',
      storageFileName: enc1.storageFileName,
      mimeType: 'text/plain',
      sizeBytes: sampleDoc1.length,
      category: 'payroll_archive',
      ownerName: 'HR Payroll Department',
      ownerId: 'admin',
      year: 2026,
      quarter: 'Q3',
      uploadedBy: 'HR Operations',
      uploadedAt: '2026-10-02T14:20:00.000Z',
      encryptionAlgorithm: 'AES-256-GCM',
      sha256Digest: enc1.sha256Digest,
      ivHex: enc1.ivHex,
      authTagHex: enc1.authTagHex,
    },
    {
      id: 'doc-seed-2',
      title: '2026 Commercial Fleet Insurance Policy',
      fileName: 'jab-fleet-insurance-2026.txt',
      storageFileName: enc2.storageFileName,
      mimeType: 'text/plain',
      sizeBytes: sampleDoc2.length,
      category: 'vehicle_insurance',
      ownerName: 'Carlos Mendez',
      ownerId: 'drv-carlos',
      year: 2026,
      quarter: 'Q1',
      uploadedBy: 'Fleet Compliance',
      uploadedAt: '2026-01-15T09:30:00.000Z',
      encryptionAlgorithm: 'AES-256-GCM',
      sha256Digest: enc2.sha256Digest,
      ivHex: enc2.ivHex,
      authTagHex: enc2.authTagHex,
    },
    {
      id: 'doc-seed-3',
      title: 'OSHA Clinical Sanitization Certificate — Maya Alvarez',
      fileName: 'maya-alvarez-osha-cert-2025.txt',
      storageFileName: enc3.storageFileName,
      mimeType: 'text/plain',
      sizeBytes: sampleDoc3.length,
      category: 'site_compliance',
      ownerName: 'Maya Alvarez',
      ownerId: 'stf-maya',
      year: 2025,
      quarter: 'Q3',
      uploadedBy: 'HR Operations',
      uploadedAt: '2025-09-14T16:10:00.000Z',
      encryptionAlgorithm: 'AES-256-GCM',
      sha256Digest: enc3.sha256Digest,
      ivHex: enc3.ivHex,
      authTagHex: enc3.authTagHex,
    },
  ];

  const db: DatabaseSchema = {
    users: [],
    staff,
    sites,
    shifts,
    checkIns,
    routes,
    kmLogs,
    payroll: [],
    serviceHistory,
    feedback,
    notifications,
    documents,
  };

  db.payroll = computeWeeklyPayroll(db, weekStart);
  return db;
}

function resolveLaborLawConfig(input?: Partial<LaborLawConfig>): LaborLawConfig {
  const preset: LaborLawPreset =
    input?.preset === 'daily_weekly_ca' || input?.preset === 'custom' ? input.preset : 'flsa_weekly';

  if (preset === 'daily_weekly_ca') {
    return {
      preset: 'daily_weekly_ca',
      label: 'Daily + Weekly (>8h/day @ 1.5x, >12h/day @ 2.0x)',
      weeklyRegularCap: 40,
      dailyOvertimeThreshold: 8,
      overtimeMultiplier: 1.5,
      dailyDoubleTimeThreshold: 12,
      doubleTimeMultiplier: 2.0,
    };
  }

  if (preset === 'custom') {
    const weeklyRegularCap = Math.max(20, Math.min(60, Number(input?.weeklyRegularCap) || 40));
    const dailyOT =
      input?.dailyOvertimeThreshold && Number(input.dailyOvertimeThreshold) > 0
        ? Math.max(4, Math.min(16, Number(input.dailyOvertimeThreshold)))
        : null;
    const overtimeMultiplier = Math.max(1.1, Math.min(3, Number(input?.overtimeMultiplier) || 1.5));
    const dailyDT =
      input?.dailyDoubleTimeThreshold && Number(input.dailyDoubleTimeThreshold) > 0
        ? Math.max(8, Math.min(20, Number(input.dailyDoubleTimeThreshold)))
        : null;
    const doubleTimeMultiplier = Math.max(1.5, Math.min(3.5, Number(input?.doubleTimeMultiplier) || 2.0));
    return {
      preset: 'custom',
      label: `Custom (${weeklyRegularCap}h/wk @ ${overtimeMultiplier}x${dailyOT ? `, >${dailyOT}h/day` : ''})`,
      weeklyRegularCap,
      dailyOvertimeThreshold: dailyOT,
      overtimeMultiplier,
      dailyDoubleTimeThreshold: dailyDT,
      doubleTimeMultiplier,
    };
  }

  return {
    preset: 'flsa_weekly',
    label: 'Federal FLSA (>40h/wk @ 1.5x)',
    weeklyRegularCap: 40,
    dailyOvertimeThreshold: null,
    overtimeMultiplier: 1.5,
    dailyDoubleTimeThreshold: null,
    doubleTimeMultiplier: 2.0,
  };
}

function computeWeeklyPayroll(
  db: DatabaseSchema,
  weekStart: string,
  laborInput?: Partial<LaborLawConfig>
): PayrollRecord[] {
  const law = resolveLaborLawConfig(laborInput);
  const existingMap = new Map<string, PayrollRecord>();
  for (const p of db.payroll) {
    if (p.weekStart === weekStart) {
      existingMap.set(p.staffId, p);
    }
  }

  return db.staff.map((member) => {
    const memberShifts = db.shifts.filter(
      (s) => s.staffId === member.id && s.weekStart === weekStart
    );

    let dailyRegularAccum = 0;
    let dailyOtAccum = 0;
    let dailyDtAccum = 0;

    let verifiedGpsShifts = 0;
    let gpsAlertCount = 0;

    for (const s of memberShifts) {
      const hrs = s.actualHours > 0 ? s.actualHours : s.scheduledHours;
      const shiftCheckIns = db.checkIns.filter((c) => c.shiftId === s.id);
      if (shiftCheckIns.some((c) => c.verifiedOnSite)) {
        verifiedGpsShifts += 1;
      }
      if (s.status === 'alert' || shiftCheckIns.some((c) => !c.verifiedOnSite)) {
        gpsAlertCount += 1;
      }

      if (law.dailyOvertimeThreshold !== null) {
        const dtThreshold = law.dailyDoubleTimeThreshold ?? 24;
        const regPart = Math.min(hrs, law.dailyOvertimeThreshold);
        const dtPart = Math.max(0, hrs - dtThreshold);
        const otPart = Math.max(0, Math.min(hrs, dtThreshold) - law.dailyOvertimeThreshold);
        dailyRegularAccum += regPart;
        dailyOtAccum += otPart;
        dailyDtAccum += dtPart;
      } else {
        dailyRegularAccum += hrs;
      }
    }

    // Apply weekly regular cap across accumulated regular hours
    const weeklyCap = law.preset === 'flsa_weekly' ? member.regularWeeklyCap : law.weeklyRegularCap;
    const regularHours = Number(Math.min(dailyRegularAccum, weeklyCap).toFixed(2));
    const weeklyOverflowOt = Math.max(0, dailyRegularAccum - weeklyCap);
    const overtimeHours = Number((dailyOtAccum + weeklyOverflowOt).toFixed(2));
    const doubleTimeHours = Number(dailyDtAccum.toFixed(2));

    const regularPay = Number((regularHours * member.hourlyRate).toFixed(2));
    const overtimePay = Number(
      (overtimeHours * member.hourlyRate * law.overtimeMultiplier).toFixed(2)
    );
    const doubleTimePay = Number(
      (doubleTimeHours * member.hourlyRate * law.doubleTimeMultiplier).toFixed(2)
    );
    const tipsEarned = Number(
      db.feedback
        .filter((f) => f.staffId === member.id)
        .reduce((sum, f) => sum + f.tipAmount, 0)
        .toFixed(2)
    );
    const travelReimbursement = Number(
      db.kmLogs
        .filter((k) => k.driverId === member.id && k.status !== 'pending')
        .reduce((sum, k) => sum + k.reimbursementAmount, 0)
        .toFixed(2)
    );
    const grossPay = Number(
      (regularPay + overtimePay + doubleTimePay + tipsEarned + travelReimbursement).toFixed(2)
    );
    const prev = existingMap.get(member.id);

    return {
      id: prev?.id ?? `pay-${weekStart}-${member.id}`,
      periodLabel: `Week of ${weekStart}`,
      weekStart,
      laborLawLabel: law.label,
      staffId: member.id,
      staffName: member.name,
      role: member.role,
      regularHours,
      overtimeHours,
      doubleTimeHours,
      hourlyRate: member.hourlyRate,
      regularPay,
      overtimePay,
      doubleTimePay,
      tipsEarned,
      travelReimbursement,
      grossPay,
      verifiedGpsShifts,
      totalShifts: memberShifts.length,
      gpsAlertCount,
      status: prev?.status ?? 'draft',
      generatedAt: new Date().toISOString(),
    };
  });
}

function loadDatabase(): DatabaseSchema {
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && Array.isArray(parsed.staff)) {
        return parsed;
      }
    } catch {
      // Fallback to fresh seed if corrupted
    }
  }
  const seeded = createSeedDatabase();
  saveDatabase(seeded);
  return seeded;
}

function saveDatabase(db: DatabaseSchema) {
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

let db: DatabaseSchema = loadDatabase();

// Re-verify seeded encrypted files exist with current in-memory VAULT_KEY on boot
function ensureSeedVaultFiles() {
  for (const doc of db.documents) {
    const safeName = doc.storageFileName.replace(/[^a-zA-Z0-9._-]/g, '');
    const resolved = path.resolve(VAULT_DIR, safeName);
    let needsReseal = !fs.existsSync(resolved);
    if (!needsReseal) {
      try {
        decryptVaultBuffer(doc);
      } catch {
        needsReseal = true;
      }
    }
    if (needsReseal && doc.id.startsWith('doc-seed-')) {
      const content = Buffer.from(
        `JAB Cleaning Service LLC\nDocument: ${doc.title}\nOwner: ${doc.ownerName}\nArchived: ${doc.uploadedAt}\nIntegrity Record: ${doc.id}\n`,
        'utf8'
      );
      const sealed = encryptAndSaveBuffer(content, safeName);
      doc.ivHex = sealed.ivHex;
      doc.authTagHex = sealed.authTagHex;
      doc.sha256Digest = sealed.sha256Digest;
      doc.sizeBytes = content.length;
    }
  }
  saveDatabase(db);
}
ensureSeedVaultFiles();

// Real-time SSE clients
const sseClients = new Set<Response>();
function broadcastEvent(event: string, data: unknown) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const user = verifyToken(token);
  if (!user) {
    res.status(401).json({ error: 'Session expired or invalid token.' });
    return;
  }
  req.user = user;
  next();
}

function requireRole(roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient role permissions.' });
      return;
    }
    next();
  };
}

function sanitizeDocumentsForUser(docs: VaultDocumentInternal[], user: NonNullable<AuthedRequest['user']>) {
  const filtered =
    user.role === 'admin'
      ? docs
      : docs.filter(
          (d) =>
            d.ownerId === user.linkedProfileId ||
            d.ownerId === user.id ||
            (user.role === 'client' && d.category === 'site_compliance')
        );
  return filtered.map(({ storageFileName: _hidden, ...pub }) => pub);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/public-config', (_req, res) => {
    res.json({
      mapsApiKey: process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '',
    });
  });

  app.get('/api/auth/status', (req: AuthedRequest, res) => {
    const header = req.headers.authorization;
    const token = header && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const user = token ? verifyToken(token) : null;
    const adminClaimed = db.users.some((u) => u.role === 'admin');
    const envPasscodeConfigured = Boolean(
      process.env.JAB_ADMIN_PASSCODE && process.env.JAB_ADMIN_PASSCODE.trim().length > 0
    );

    res.json({
      adminClaimed,
      envPasscodeConfigured,
      user,
      vaultKeyPersistent: Boolean(process.env.VAULT_ENCRYPTION_KEY),
      staffDirectory: db.staff.map((s) => ({ id: s.id, name: s.name, role: s.role, email: s.email })),
      clientSites: db.sites.map((s) => ({
        id: s.id,
        name: s.name,
        clientName: s.clientName,
        clientEmail: s.clientEmail,
      })),
    });
  });

  // One-time HR Admin bootstrap claim when JAB_ADMIN_PASSCODE is unset and no admin exists yet
  app.post('/api/auth/claim-admin', (req, res) => {
    const envPasscode = process.env.JAB_ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      res.status(403).json({
        error: 'HR Admin passcode is configured via environment secrets. Use Sign In instead.',
      });
      return;
    }
    if (db.users.some((u) => u.role === 'admin')) {
      res.status(409).json({
        error: 'HR Admin account has already been claimed. Please sign in with your credentials.',
      });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !email.includes('@') || name.length < 2 || password.length < 6) {
      res.status(400).json({
        error: 'Provide a valid email, name, and password (minimum 6 characters).',
      });
      return;
    }

    const adminUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      email,
      name,
      role: 'admin',
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    db.users.push(adminUser);
    saveDatabase(db);

    const publicUser = {
      id: adminUser.id,
      email: adminUser.email,
      name: adminUser.name,
      role: adminUser.role,
    };
    const token = signToken(publicUser);
    res.json({ token, user: publicUser });
  });

  // Standard Login (or env passcode login for HR Admin)
  app.post('/api/auth/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const envPasscode = process.env.JAB_ADMIN_PASSCODE?.trim();
    const user = db.users.find((u) => u.email === email);

    if (user) {
      const validUserPass = verifyPassword(password, user.passwordHash);
      const validEnvOverride =
        user.role === 'admin' && Boolean(envPasscode) && timingSafeStringEqual(password, envPasscode!);
      if (!validUserPass && !validEnvOverride) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      const publicUser = {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        linkedProfileId: user.linkedProfileId,
      };
      res.json({ token: signToken(publicUser), user: publicUser });
      return;
    }

    // If no user record exists yet and JAB_ADMIN_PASSCODE matches, allow HR Admin sign-in
    if (envPasscode && timingSafeStringEqual(password, envPasscode)) {
      const publicUser = {
        id: 'usr-env-admin',
        email,
        name: 'HR Operations Admin',
        role: 'admin' as UserRole,
      };
      res.json({ token: signToken(publicUser), user: publicUser });
      return;
    }

    res.status(401).json({ error: 'Invalid email or password.' });
  });

  // Self-registration strictly restricted to staff, driver, or client portals (never admin)
  app.post('/api/auth/register', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const requestedRole = req.body?.role;
    const linkedProfileId =
      typeof req.body?.linkedProfileId === 'string' ? req.body.linkedProfileId.trim() : undefined;

    if (requestedRole !== 'staff' && requestedRole !== 'driver' && requestedRole !== 'client') {
      res.status(403).json({ error: 'Self-registration is only permitted for staff, driver, or client portals.' });
      return;
    }
    if (!email || !email.includes('@') || name.length < 2 || password.length < 6) {
      res.status(400).json({ error: 'Valid email, name, and password (min 6 chars) required.' });
      return;
    }
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    let resolvedProfileId = linkedProfileId;
    if ((requestedRole === 'staff' || requestedRole === 'driver') && !resolvedProfileId) {
      const newProfile: StaffProfile = {
        id: `${requestedRole === 'driver' ? 'drv' : 'stf'}-${crypto.randomUUID().slice(0, 6)}`,
        name,
        email,
        phone: '(512) 555-0100',
        role: requestedRole,
        hourlyRate: requestedRole === 'driver' ? 25 : 23,
        overtimeMultiplier: 1.5,
        regularWeeklyCap: 40,
        vehiclePlate: requestedRole === 'driver' ? 'TX-JAB-901' : undefined,
        vehicleModel: requestedRole === 'driver' ? 'Ford Transit Cargo' : undefined,
        status: 'active',
      };
      db.staff.push(newProfile);
      resolvedProfileId = newProfile.id;
    }

    if (requestedRole === 'client' && !resolvedProfileId && db.sites.length > 0) {
      resolvedProfileId = db.sites[0].id;
    }

    const newUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      email,
      name,
      role: requestedRole,
      passwordHash: hashPassword(password),
      linkedProfileId: resolvedProfileId,
      createdAt: new Date().toISOString(),
    };
    db.users.push(newUser);
    saveDatabase(db);

    const publicUser = {
      id: newUser.id,
      email: newUser.email,
      name: newUser.name,
      role: newUser.role,
      linkedProfileId: newUser.linkedProfileId,
    };
    res.json({ token: signToken(publicUser), user: publicUser });
  });

  app.get('/api/events', requireAuth, (req: AuthedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const notifications = db.notifications.filter(
      (n) => n.targetRole === 'all' || n.targetRole === user.role || n.targetUserId === user.id
    );

    const isClient = user.role === 'client';
    const clientSiteId = isClient ? user.linkedProfileId : undefined;

    res.json({
      user,
      staff: isClient ? [] : db.staff,
      sites: isClient && clientSiteId ? db.sites.filter((s) => s.id === clientSiteId) : db.sites,
      shifts:
        user.role === 'admin'
          ? db.shifts
          : user.role === 'client'
            ? []
            : db.shifts.filter((s) => s.staffId === user.linkedProfileId),
      checkIns:
        user.role === 'admin'
          ? db.checkIns
          : user.role === 'client'
            ? db.checkIns.filter((c) => !clientSiteId || c.siteId === clientSiteId)
            : db.checkIns.filter((c) => c.staffId === user.linkedProfileId),
      routes:
        user.role === 'admin'
          ? db.routes
          : user.role === 'driver'
            ? db.routes.filter((r) => r.driverId === user.linkedProfileId)
            : [],
      kmLogs:
        user.role === 'admin'
          ? db.kmLogs
          : user.role === 'driver'
            ? db.kmLogs.filter((k) => k.driverId === user.linkedProfileId)
            : [],
      payroll:
        user.role === 'admin'
          ? db.payroll
          : user.role === 'client'
            ? []
            : db.payroll.filter((p) => p.staffId === user.linkedProfileId),
      serviceHistory:
        isClient && clientSiteId
          ? db.serviceHistory.filter((h) => h.siteId === clientSiteId)
          : db.serviceHistory,
      feedback:
        isClient && clientSiteId
          ? db.feedback.filter((f) => f.siteId === clientSiteId)
          : db.feedback,
      notifications,
      documents: sanitizeDocumentsForUser(db.documents, user),
      reimbursementRatePerKm: REIMBURSEMENT_RATE_PER_KM,
      vaultKeyPersistent: Boolean(process.env.VAULT_ENCRYPTION_KEY),
    });
  });

  // Admin: Add Staff or Driver
  app.post('/api/staff', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '(512) 555-0155';
    const role = req.body?.role === 'driver' ? 'driver' : 'staff';
    const hourlyRate = Number(req.body?.hourlyRate);
    const vehiclePlate = typeof req.body?.vehiclePlate === 'string' ? req.body.vehiclePlate.trim() : undefined;
    const vehicleModel = typeof req.body?.vehicleModel === 'string' ? req.body.vehicleModel.trim() : undefined;

    if (!name || !email || !Number.isFinite(hourlyRate) || hourlyRate <= 0) {
      res.status(400).json({ error: 'Valid name, email, and positive hourly rate are required.' });
      return;
    }

    const profile: StaffProfile = {
      id: `${role === 'driver' ? 'drv' : 'stf'}-${crypto.randomUUID().slice(0, 6)}`,
      name,
      email,
      phone,
      role,
      hourlyRate,
      overtimeMultiplier: 1.5,
      regularWeeklyCap: 40,
      vehiclePlate: role === 'driver' ? vehiclePlate || 'TX-JAB-NEW' : undefined,
      vehicleModel: role === 'driver' ? vehicleModel || 'Fleet Van' : undefined,
      status: 'active',
    };

    db.staff.push(profile);
    db.payroll = computeWeeklyPayroll(db, getCurrentMondayIso());
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'staff' });
    res.status(201).json(profile);
  });

  // Admin: Remove Staff or Driver
  app.delete('/api/staff/:id', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const staffId = req.params.id;
    const idx = db.staff.findIndex((s) => s.id === staffId);
    if (idx === -1) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }
    const [removed] = db.staff.splice(idx, 1);
    db.shifts = db.shifts.filter((s) => s.staffId !== staffId);
    db.payroll = db.payroll.filter((p) => p.staffId !== staffId);
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'staff' });
    res.json({ deleted: removed.id });
  });

  // Admin: Add Client Site
  app.post('/api/sites', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const clientName = typeof req.body?.clientName === 'string' ? req.body.clientName.trim() : '';
    const clientEmail = typeof req.body?.clientEmail === 'string' ? req.body.clientEmail.trim().toLowerCase() : '';
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    const lat = Number(req.body?.lat) || 30.2672;
    const lng = Number(req.body?.lng) || -97.7431;
    const geofenceRadiusM = Math.max(50, Math.min(2000, Number(req.body?.geofenceRadiusM) || 180));
    const serviceTier = typeof req.body?.serviceTier === 'string' ? req.body.serviceTier.trim() : 'Commercial Maintenance';

    if (!name || !clientName || !address) {
      res.status(400).json({ error: 'Site name, client name, and address are required.' });
      return;
    }

    const site: ClientSite = {
      id: `site-${crypto.randomUUID().slice(0, 6)}`,
      name,
      clientName,
      clientEmail: clientEmail || 'facilities@client.example',
      address,
      lat,
      lng,
      geofenceRadiusM,
      serviceTier,
    };

    db.sites.push(site);
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'sites' });
    res.status(201).json(site);
  });

  // Admin: Remove Client Site
  app.delete('/api/sites/:id', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const siteId = req.params.id;
    const idx = db.sites.findIndex((s) => s.id === siteId);
    if (idx === -1) {
      res.status(404).json({ error: 'Client site not found.' });
      return;
    }
    const [removed] = db.sites.splice(idx, 1);
    db.shifts = db.shifts.filter((s) => s.siteId !== siteId);
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'sites' });
    res.json({ deleted: removed.id });
  });

  // Admin: Create Weekly Duty Shift
  app.post('/api/shifts', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const staffId = String(req.body?.staffId || '');
    const siteId = String(req.body?.siteId || '');
    const date = String(req.body?.date || '');
    const startTime = String(req.body?.startTime || '08:00');
    const endTime = String(req.body?.endTime || '16:00');
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : undefined;

    const member = db.staff.find((s) => s.id === staffId);
    const site = db.sites.find((s) => s.id === siteId);
    if (!member || !site || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Valid staff member, site, and date (YYYY-MM-DD) required.' });
      return;
    }

    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    const scheduledHours = Math.max(0.5, Number((((eh * 60 + em) - (sh * 60 + sm)) / 60).toFixed(2)));
    const dObj = new Date(`${date}T12:00:00Z`);
    const dayIndex = (dObj.getUTCDay() + 6) % 7;
    const dayLabel = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][dayIndex];
    const monday = new Date(dObj);
    monday.setUTCDate(dObj.getUTCDate() - dayIndex);
    const weekStart = monday.toISOString().slice(0, 10);

    const newShift: WeeklyShift = {
      id: `shf-${crypto.randomUUID().slice(0, 8)}`,
      weekStart,
      date,
      dayLabel,
      staffId: member.id,
      staffName: member.name,
      staffRole: member.role,
      siteId: site.id,
      siteName: site.name,
      siteAddress: site.address,
      siteLat: site.lat,
      siteLng: site.lng,
      startTime,
      endTime,
      scheduledHours,
      actualHours: 0,
      status: 'scheduled',
      notes,
    };

    db.shifts.push(newShift);
    db.payroll = computeWeeklyPayroll(db, weekStart);

    const notif: AppNotification = {
      id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
      title: `New Shift Assigned (${dayLabel} ${date})`,
      message: `${member.name} scheduled at ${site.name} (${startTime}-${endTime}).`,
      category: 'schedule_update',
      priority: 'normal',
      targetRole: member.role,
      createdAt: new Date().toISOString(),
      readBy: [],
    };
    db.notifications.unshift(notif);
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'shifts' });
    broadcastEvent('notification', notif);
    res.status(201).json(newShift);
  });

  app.delete('/api/shifts/:id', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const idx = db.shifts.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Shift not found.' });
      return;
    }
    const [removed] = db.shifts.splice(idx, 1);
    db.payroll = computeWeeklyPayroll(db, removed.weekStart);
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'shifts' });
    res.json({ deleted: removed.id });
  });

  // Real-time GPS Shift Check-in / Check-out
  app.post('/api/checkins', requireAuth, requireRole(['admin', 'staff', 'driver']), (req: AuthedRequest, res) => {
    const shiftId = String(req.body?.shiftId || '');
    const action = req.body?.action === 'check_out' ? 'check_out' : 'check_in';
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const gpsSource = req.body?.gpsSource === 'site_simulator' ? 'site_simulator' : 'device_gps';

    const shift = db.shifts.find((s) => s.id === shiftId);
    if (!shift || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Valid shiftId and GPS coordinates required.' });
      return;
    }
    if (req.user!.role !== 'admin' && req.user!.linkedProfileId !== shift.staffId) {
      res.status(403).json({ error: 'Cannot check in for another staff member.' });
      return;
    }

    const site = db.sites.find((s) => s.id === shift.siteId);
    const geofenceRadiusM = site?.geofenceRadiusM ?? 180;
    const distanceMeters = haversineMeters(lat, lng, shift.siteLat, shift.siteLng);
    const verifiedOnSite = distanceMeters <= geofenceRadiusM;

    const record: CheckInRecord = {
      id: `chk-${crypto.randomUUID().slice(0, 8)}`,
      shiftId: shift.id,
      staffId: shift.staffId,
      staffName: shift.staffName,
      siteId: shift.siteId,
      siteName: shift.siteName,
      action,
      timestamp: new Date().toISOString(),
      lat,
      lng,
      distanceMeters,
      verifiedOnSite,
      geofenceRadiusM,
      gpsSource,
    };

    db.checkIns.unshift(record);
    if (action === 'check_in') {
      shift.status = verifiedOnSite ? 'checked_in' : 'alert';
    } else {
      shift.status = 'completed';
      shift.actualHours = shift.scheduledHours;
    }

    const member = db.staff.find((m) => m.id === shift.staffId);
    if (member) {
      member.status = action === 'check_in' ? 'on_shift' : 'active';
    }

    if (!verifiedOnSite) {
      const alertNotif: AppNotification = {
        id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
        title: `Location Alert: ${shift.staffName}`,
        message: `${action === 'check_in' ? 'Check-in' : 'Check-out'} recorded ${distanceMeters}m from ${shift.siteName} (limit ${geofenceRadiusM}m).`,
        category: 'location_alert',
        priority: 'urgent',
        targetRole: 'admin',
        createdAt: new Date().toISOString(),
        readBy: [],
      };
      db.notifications.unshift(alertNotif);
      broadcastEvent('notification', alertNotif);
    }

    db.payroll = computeWeeklyPayroll(db, shift.weekStart);
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'checkins' });
    res.status(201).json(record);
  });

  // Real-Time Driver GPS Route Broadcast
  app.post('/api/driver/location', requireAuth, requireRole(['admin', 'driver']), (req: AuthedRequest, res) => {
    const routeId = String(req.body?.routeId || '');
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const speedKmh = Number.isFinite(Number(req.body?.speedKmh)) ? Number(req.body.speedKmh) : 45;
    const heading = Number.isFinite(Number(req.body?.heading)) ? Number(req.body.heading) : 0;
    const stopLabel = typeof req.body?.stopLabel === 'string' ? req.body.stopLabel.trim() : undefined;

    const route = db.routes.find((r) => r.id === routeId);
    if (!route || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Valid routeId and coordinates required.' });
      return;
    }
    if (req.user!.role !== 'admin' && req.user!.linkedProfileId !== route.driverId) {
      res.status(403).json({ error: 'Cannot update another driver route.' });
      return;
    }

    const prev = route.breadcrumbs[route.breadcrumbs.length - 1];
    if (prev) {
      const deltaKm = haversineMeters(prev.lat, prev.lng, lat, lng) / 1000;
      route.totalKm = Number((route.totalKm + deltaKm).toFixed(2));
    }

    const crumb: RouteBreadcrumb = {
      lat,
      lng,
      timestamp: new Date().toISOString(),
      speedKmh,
      heading,
      stopLabel,
    };
    route.breadcrumbs.push(crumb);
    route.status = 'active';

    saveDatabase(db);
    broadcastEvent('vehicle_location', { routeId: route.id, breadcrumb: crumb, totalKm: route.totalKm });
    res.status(201).json({ routeId: route.id, breadcrumb: crumb, totalKm: route.totalKm });
  });

  // Driver Car Kilometres Logging for Travel Reimbursement
  app.post('/api/driver/km-logs', requireAuth, requireRole(['admin', 'driver']), (req: AuthedRequest, res) => {
    const driverId =
      req.user!.role === 'driver' && req.user!.linkedProfileId
        ? req.user!.linkedProfileId
        : String(req.body?.driverId || '');
    const driver = db.staff.find((s) => s.id === driverId && s.role === 'driver');
    if (!driver) {
      res.status(400).json({ error: 'Valid driver profile required.' });
      return;
    }

    const startKm = Number(req.body?.startKm);
    const endKm = Number(req.body?.endKm);
    const date = typeof req.body?.date === 'string' ? req.body.date : new Date().toISOString().slice(0, 10);
    const routeSummary = typeof req.body?.routeSummary === 'string' ? req.body.routeSummary.trim() : '';

    if (!Number.isFinite(startKm) || !Number.isFinite(endKm) || endKm <= startKm || !routeSummary) {
      res.status(400).json({ error: 'End odometer must exceed start odometer and include route summary.' });
      return;
    }

    const distanceKm = Number((endKm - startKm).toFixed(1));
    const reimbursementAmount = Number((distanceKm * REIMBURSEMENT_RATE_PER_KM).toFixed(2));

    const log: VehicleKmLog = {
      id: `km-${crypto.randomUUID().slice(0, 8)}`,
      driverId: driver.id,
      driverName: driver.name,
      vehiclePlate: driver.vehiclePlate || 'TX-JAB-FLEET',
      date,
      startKm,
      endKm,
      distanceKm,
      ratePerKm: REIMBURSEMENT_RATE_PER_KM,
      reimbursementAmount,
      routeSummary,
      status: req.user!.role === 'admin' ? 'approved' : 'pending',
      createdAt: new Date().toISOString(),
    };

    db.kmLogs.unshift(log);
    db.payroll = computeWeeklyPayroll(db, getCurrentMondayIso());
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'km_logs' });
    res.status(201).json(log);
  });

  app.patch('/api/driver/km-logs/:id/status', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const log = db.kmLogs.find((k) => k.id === req.params.id);
    if (!log) {
      res.status(404).json({ error: 'Kilometre log not found.' });
      return;
    }
    const status = req.body?.status;
    if (status !== 'pending' && status !== 'approved' && status !== 'reimbursed') {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    log.status = status;
    db.payroll = computeWeeklyPayroll(db, getCurrentMondayIso());
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'km_logs' });
    res.json(log);
  });

  // Automated Payroll Generation & Status Transitions
  app.post('/api/payroll/generate', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const weekStart =
      typeof req.body?.weekStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.weekStart)
        ? req.body.weekStart
        : getCurrentMondayIso();
    const laborLaw = req.body?.laborLaw as Partial<LaborLawConfig> | undefined;

    const refreshed = computeWeeklyPayroll(db, weekStart, laborLaw);
    const others = db.payroll.filter((p) => p.weekStart !== weekStart);
    db.payroll = [...refreshed, ...others];

    const notif: AppNotification = {
      id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
      title: `Automated Payroll Report Generated`,
      message: `Payroll report for week of ${weekStart} recalculated under ${refreshed[0]?.laborLawLabel || 'labor rules'} with GPS shift verification.`,
      category: 'payroll',
      priority: 'normal',
      targetRole: 'admin',
      createdAt: new Date().toISOString(),
      readBy: [],
    };
    db.notifications.unshift(notif);
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'payroll' });
    res.json(db.payroll);
  });

  app.patch('/api/payroll/:id/status', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const item = db.payroll.find((p) => p.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Payroll record not found.' });
      return;
    }
    const status = req.body?.status;
    if (status !== 'draft' && status !== 'approved' && status !== 'processed') {
      res.status(400).json({ error: 'Invalid payroll status.' });
      return;
    }
    item.status = status;
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'payroll' });
    res.json(item);
  });

  // Client Feedback & Performance Tips
  app.post('/api/client/feedback', requireAuth, requireRole(['admin', 'client']), (req: AuthedRequest, res) => {
    const serviceId = String(req.body?.serviceId || '');
    const rating = Number(req.body?.rating);
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
    const tipAmount = Math.max(0, Number(req.body?.tipAmount || 0));
    const staffId = String(req.body?.staffId || '');

    const service = db.serviceHistory.find((s) => s.id === serviceId);
    const site = service ? db.sites.find((st) => st.id === service.siteId) : undefined;
    const staffMember = db.staff.find((m) => m.id === staffId) || db.staff[0];

    if (!service || !site || !Number.isFinite(rating) || rating < 1 || rating > 5 || !comment) {
      res.status(400).json({ error: 'Valid service visit, rating (1-5), and comment required.' });
      return;
    }

    const fb: ClientFeedback = {
      id: `fb-${crypto.randomUUID().slice(0, 8)}`,
      serviceId: service.id,
      siteId: site.id,
      siteName: site.name,
      clientName: site.clientName,
      staffId: staffMember.id,
      staffName: staffMember.name,
      rating,
      comment,
      tipAmount: Number(tipAmount.toFixed(2)),
      createdAt: new Date().toISOString(),
    };

    service.feedbackId = fb.id;
    db.feedback.unshift(fb);
    db.payroll = computeWeeklyPayroll(db, getCurrentMondayIso());

    const notif: AppNotification = {
      id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
      title: `Client Feedback: ${rating}/5 Stars${tipAmount > 0 ? ` + $${tipAmount.toFixed(2)} Tip` : ''}`,
      message: `${site.clientName} reviewed ${site.name} for ${staffMember.name}: "${comment}"`,
      category: 'client_feedback',
      priority: 'normal',
      targetRole: 'all',
      createdAt: new Date().toISOString(),
      readBy: [],
    };
    db.notifications.unshift(notif);
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'feedback' });
    broadcastEvent('notification', notif);
    res.status(201).json(fb);
  });

  // Notifications Broadcast & Read State
  app.post('/api/notifications', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const category =
      req.body?.category === 'location_alert' ||
      req.body?.category === 'payroll' ||
      req.body?.category === 'client_feedback'
        ? req.body.category
        : 'schedule_update';
    const priority = req.body?.priority === 'urgent' ? 'urgent' : 'normal';
    const targetRole =
      req.body?.targetRole === 'staff' ||
      req.body?.targetRole === 'driver' ||
      req.body?.targetRole === 'client' ||
      req.body?.targetRole === 'admin'
        ? req.body.targetRole
        : 'all';

    if (!title || !message) {
      res.status(400).json({ error: 'Title and message required.' });
      return;
    }

    const notif: AppNotification = {
      id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
      title,
      message,
      category,
      priority,
      targetRole,
      createdAt: new Date().toISOString(),
      readBy: [],
    };
    db.notifications.unshift(notif);
    saveDatabase(db);
    broadcastEvent('notification', notif);
    res.status(201).json(notif);
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const notif = db.notifications.find((n) => n.id === req.params.id);
    if (!notif) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    if (!notif.readBy.includes(req.user!.id)) {
      notif.readBy.push(req.user!.id);
      saveDatabase(db);
    }
    res.json(notif);
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    for (const notif of db.notifications) {
      if (!notif.readBy.includes(req.user!.id)) {
        notif.readBy.push(req.user!.id);
      }
    }
    saveDatabase(db);
    res.json({ ok: true });
  });

  // Encrypted AES-256-GCM Document Vault & Historical Data Retrieval
  app.post('/api/documents/upload', requireAuth, (req: AuthedRequest, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'application/octet-stream';
    const contentBase64 = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '';
    const category = req.body?.category || 'site_compliance';
    const year = Number(req.body?.year) || new Date().getFullYear();
    const quarter = typeof req.body?.quarter === 'string' ? req.body.quarter : 'Q4';

    if (!title || !fileName || !contentBase64) {
      res.status(400).json({ error: 'Title, fileName, and file content are required.' });
      return;
    }

    const buffer = Buffer.from(contentBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'File must be between 1 byte and 10 MB.' });
      return;
    }

    const id = `doc-${crypto.randomUUID().slice(0, 8)}`;
    const sealed = encryptAndSaveBuffer(buffer, `${id}.enc`);

    const docRecord: VaultDocumentInternal = {
      id,
      title,
      fileName: path.basename(fileName),
      storageFileName: sealed.storageFileName,
      mimeType,
      sizeBytes: buffer.length,
      category,
      ownerName: req.user!.name,
      ownerId: req.user!.linkedProfileId || req.user!.id,
      year,
      quarter,
      uploadedBy: req.user!.name,
      uploadedAt: new Date().toISOString(),
      encryptionAlgorithm: 'AES-256-GCM',
      sha256Digest: sealed.sha256Digest,
      ivHex: sealed.ivHex,
      authTagHex: sealed.authTagHex,
    };

    db.documents.unshift(docRecord);
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'documents' });
    const { storageFileName: _hidden, ...pub } = docRecord;
    res.status(201).json(pub);
  });

  app.get('/api/documents/:id/download', requireAuth, (req: AuthedRequest, res) => {
    const docRecord = db.documents.find((d) => d.id === req.params.id);
    if (!docRecord) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const user = req.user!;
    const allowed =
      user.role === 'admin' ||
      docRecord.ownerId === user.linkedProfileId ||
      docRecord.ownerId === user.id ||
      (user.role === 'client' && docRecord.category === 'site_compliance');
    if (!allowed) {
      res.status(403).json({ error: 'Access denied for this encrypted document.' });
      return;
    }

    try {
      const decrypted = decryptVaultBuffer(docRecord);
      res.setHeader('Content-Type', docRecord.mimeType || 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${docRecord.fileName.replace(/["\r\n]/g, '')}"`
      );
      res.send(decrypted);
    } catch {
      res.status(500).json({ error: 'Failed to decrypt document. Check VAULT_ENCRYPTION_KEY.' });
    }
  });

  app.delete('/api/documents/:id', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const idx = db.documents.findIndex((d) => d.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const [removed] = db.documents.splice(idx, 1);
    const safeName = removed.storageFileName.replace(/[^a-zA-Z0-9._-]/g, '');
    const resolved = path.resolve(VAULT_DIR, safeName);
    if (resolved.startsWith(VAULT_DIR + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
    saveDatabase(db);
    broadcastEvent('data_updated', { scope: 'documents' });
    res.json({ deleted: removed.id });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JAB Cleaning Service LLC Operations Server listening on http://localhost:${PORT}`);
  });
}

startServer();
