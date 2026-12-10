import 'dotenv/config';
import { PrismaClient } from '../generated/prisma/client';
import {
  UserRole,
  UserStatus,
  FeeType,
  FeeCalculationType,
  ItemCategory,
  VerificationStatus,
} from '../generated/prisma/enums';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import argon2 from 'argon2';

const adapter = new PrismaMariaDb({
  host: process.env.DATABASE_HOST,
  user: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  database: process.env.DATABASE_NAME,
  connectionLimit: 5,
});
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('Starting seed...');

  // 1. COMPANY & BRANCH
  const company = await prisma.company.upsert({
    where: { code: 'GDK' },
    update: {},
    create: {
      code: 'GDK',
      name: 'Gadaikan Syariah',
      legalName: 'PT Gadaikan Syariah Nusantara',
      address: 'Jl. Sudirman No. 123, Jakarta Pusat',
      phone: '+62211234567',
      email: 'info@gadaikansyariah.id',
      website: 'https://gadaikansyariah.id',
      isActive: true,
    },
  });

  const branch = await prisma.branch.upsert({
    where: { companyId_code: { companyId: company.id, code: 'PUSAT' } },
    update: {},
    create: {
      companyId: company.id,
      code: 'PUSAT',
      name: 'Cabang Pusat Jakarta',
      address: 'Jl. Sudirman No. 123, Jakarta Pusat',
      province: 'DKI Jakarta',
      city: 'Jakarta Pusat',
      district: 'Tanah Abang',
      village: 'Karet Tengsin',
      postalCode: '10220',
      phone: '+62211234567',
      email: 'pusat@gadaikansyariah.id',
      isActive: true,
    },
  });

  console.log('Company & Branch ready');

  // 2. CHART OF ACCOUNTS (Standar Pegadaian Syariah Non-Riba)
  const accounts = [
    { code: '111', name: 'Kas Cabang', description: 'Kas tunai operasional cabang' },
    { code: '112', name: 'Bank Operasional', description: 'Rekening bank perusahaan' },
    { code: '121', name: 'Piutang Qardh', description: 'Piutang pokok pinjaman qardh nasabah' },
    { code: '122', name: 'Piutang Ujrah', description: 'Piutang jasa simpan/ujrah' },
    { code: '123', name: 'Piutang Administrasi', description: 'Piutang biaya administrasi' },
    { code: '131', name: 'Barang Gadai - Elektronik', description: 'Aset titipan jaminan elektronik' },
    { code: '132', name: 'Barang Gadai - Kendaraan', description: 'Aset titipan jaminan kendaraan' },
    { code: '133', name: 'Barang Gadai - Emas/Perhiasan', description: 'Aset titipan jaminan emas' },
    { code: '139', name: 'Barang Gadai - Lainnya', description: 'Aset titipan jaminan lainnya' },
    { code: '141', name: 'Persediaan Barang Lelang', description: 'Barang jaminan dalam proses lelang' },
    { code: '211', name: 'Utang Operasional', description: 'Utang usaha dan operasional' },
    { code: '212', name: 'Titipan Surplus Lelang Nasabah', description: 'Kelebihan hasil lelang hak nasabah' },
    { code: '311', name: 'Modal Disetor', description: 'Modal awal perusahaan' },
    { code: '321', name: 'Laba Ditahan', description: 'Akumulasi saldo laba' },
    { code: '411', name: 'Pendapatan Ujrah', description: 'Pendapatan jasa penyimpanan (ujrah)' },
    { code: '412', name: 'Pendapatan Administrasi', description: 'Pendapatan biaya administrasi akad' },
    { code: '413', name: 'Pendapatan Lelang', description: 'Pendapatan penyelesaian lelang' },
    { code: '419', name: 'Pendapatan Lain-lain', description: 'Pendapatan operasional lain' },
    { code: '511', name: 'Beban Gaji & Tunjangan', description: 'Beban SDM' },
    { code: '512', name: 'Beban Sewa Kantor', description: 'Beban sewa ruang dan gudang' },
    { code: '513', name: 'Beban Utilitas', description: 'Listrik, air, internet' },
    { code: '519', name: 'Beban Lain-lain', description: 'Beban operasional lain' },
  ];

  for (const acc of accounts) {
    await prisma.chartOfAccount.upsert({
      where: { companyId_code: { companyId: company.id, code: acc.code } },
      update: { name: acc.name, description: acc.description },
      create: {
        companyId: company.id,
        code: acc.code,
        name: acc.name,
        description: acc.description,
        isActive: true,
      },
    });
  }

  console.log('Chart of Accounts ready');

  // 3. FEE RULES (Ujrah jasa penyimpanan non-riba per hari + biaya administrasi tetap)
  const feeRules = [
    {
      name: 'Ujrah Harian Standar',
      description: 'Ujrah jasa penyimpanan per hari untuk barang standar/elektronik',
      type: FeeType.UJRAH,
      calculationType: FeeCalculationType.PER_DAY,
      itemCategory: null,
      amountPerDay: '5000.00',
      fixedAmount: null,
      effectiveFrom: new Date('2025-01-01'),
      isActive: true,
    },
    {
      name: 'Ujrah Harian Emas & Perhiasan',
      description: 'Ujrah jasa penyimpanan khusus emas dan perhiasan per hari',
      type: FeeType.UJRAH,
      calculationType: FeeCalculationType.PER_DAY,
      itemCategory: ItemCategory.GOLD,
      amountPerDay: '3000.00',
      fixedAmount: null,
      effectiveFrom: new Date('2025-01-01'),
      isActive: true,
    },
    {
      name: 'Ujrah Harian Kendaraan',
      description: 'Ujrah jasa penyimpanan khusus kendaraan bermotor per hari',
      type: FeeType.UJRAH,
      calculationType: FeeCalculationType.PER_DAY,
      itemCategory: ItemCategory.VEHICLE,
      amountPerDay: '15000.00',
      fixedAmount: null,
      effectiveFrom: new Date('2025-01-01'),
      isActive: true,
    },
    {
      name: 'Biaya Administrasi Akad',
      description: 'Biaya administrasi tetap per transaksi gadai',
      type: FeeType.ADMINISTRATIVE,
      calculationType: FeeCalculationType.FIXED,
      itemCategory: null,
      amountPerDay: null,
      fixedAmount: '50000.00',
      effectiveFrom: new Date('2025-01-01'),
      isActive: true,
    },
  ];

  for (const rule of feeRules) {
    const existing = await prisma.feeRule.findFirst({
      where: { name: rule.name, type: rule.type },
    });
    if (existing) {
      await prisma.feeRule.update({
        where: { id: existing.id },
        data: rule,
      });
    } else {
      await prisma.feeRule.create({ data: rule });
    }
  }

  console.log('Fee Rules ready');

  // 4. AGREEMENT TEMPLATE (Versioned)
  const agreementTemplateContent = `# AKAD QARDH WAL RAHN (GADAI SYARIAH NON-RIBA)

**Nomor Akad:** {{agreementNumber}}
**Nomor Pengajuan:** {{applicationNumber}}
**Tanggal Akad:** {{startDate}}
**Cabang:** {{branchName}}

## PIHAK PERTAMA (MURTAHIN / PENERIMA GADAI)
Nama Perusahaan: {{companyName}}
Alamat: {{companyAddress}}

## PIHAK KEDUA (RAHIN / NASABAH)
Nama Lengkap: {{customerName}}
NIK: {{customerNik}}
Alamat: {{customerAddress}}
No. Telepon: {{customerPhone}}

## OBJEK JAMINAN (MARHUN)
Nama Barang: {{itemName}} ({{itemCategory}})
Kode Barang: {{itemCode}}
Merek / Model: {{itemBrand}} {{itemModel}}
Nomor Seri / IMEI: {{itemSerial}}
Kondisi: {{itemCondition}}

## RINCIAN KEWAJIBAN (SNAPSHOT TETAP)
- Pokok Pinjaman (Qardh): Rp {{qardhAmount}}
- Biaya Jasa Simpan (Ujrah): Rp {{ujrahAmount}}
- Biaya Administrasi: Rp {{administrativeFee}}
- Total Kewajiban Pengembalian: Rp {{totalRepaymentAmount}}
- Jangka Waktu: {{durationDays}} hari
- Tanggal Jatuh Tempo: {{maturityDate}}

## KETENTUAN AKAD
1. Pinjaman pokok diberikan dengan akad Qardh tanpa bunga/riba.
2. Barang jaminan disimpan di gudang resmi Pihak Pertama dengan biaya jasa penyimpanan (Ujrah) yang disepakati di muka dan dibekukan selama masa akad.
3. Pelunasan dilakukan sesuai total kewajiban sebelum atau pada tanggal jatuh tempo.
4. Apabila terjadi wanprestasi melewati masa tenggang dan pemberitahuan resmi, penyelesaian dilakukan sesuai syariah melalui pelelangan resmi, dan kelebihan hasil lelang (surplus) dikembalikan kepada Pihak Kedua.`;

  const template = await prisma.agreementTemplate.upsert({
    where: { companyId_code: { companyId: company.id, code: 'QARDH-STD' } },
    update: { name: 'Akad Qardh wal Rahn Standar', isActive: true },
    create: {
      companyId: company.id,
      code: 'QARDH-STD',
      name: 'Akad Qardh wal Rahn Standar',
      description: 'Template standar akad Qardh wal Rahn non-riba dengan Ujrah penyimpanan',
      isActive: true,
    },
  });

  await prisma.agreementTemplateVersion.upsert({
    where: { templateId_version: { templateId: template.id, version: '1.0' } },
    update: { content: agreementTemplateContent, isActive: true },
    create: {
      templateId: template.id,
      version: '1.0',
      content: agreementTemplateContent,
      isActive: true,
    },
  });

  console.log('Agreement Template ready');

  // 5. USERS (All 9 Roles - password meets 12-char policy: Password1234)
  const passwordHash = await argon2.hash('Password1234');

  const seedUsers: Array<{
    email: string;
    phone: string;
    nik: string;
    fullName: string;
    gender: 'MALE' | 'FEMALE';
    occupation: string;
    income: string;
    role: UserRole;
    branchScoped: boolean;
    withKycAndBank?: boolean;
  }> = [
    {
      email: 'superadmin@gadaikanjaya.com',
      phone: '+628111111111',
      nik: '3171010101010001',
      fullName: 'Super Administrator',
      gender: 'MALE',
      occupation: 'Super Admin',
      income: '50000000.00',
      role: UserRole.SUPER_ADMIN,
      branchScoped: false,
    },
    {
      email: 'admin@gadaikanjaya.com',
      phone: '+628111111112',
      nik: '3171010101010002',
      fullName: 'Admin Cabang Pusat',
      gender: 'MALE',
      occupation: 'Kepala Cabang',
      income: '18000000.00',
      role: UserRole.ADMIN,
      branchScoped: true,
    },
    {
      email: 'staff@gadaikanjaya.com',
      phone: '+628111111113',
      nik: '3171010101010003',
      fullName: 'Staff Front Office',
      gender: 'FEMALE',
      occupation: 'Front Office',
      income: '8000000.00',
      role: UserRole.STAFF,
      branchScoped: true,
    },
    {
      email: 'appraiser@gadaikanjaya.com',
      phone: '+628111111114',
      nik: '3171010101010004',
      fullName: 'Penilai Senior',
      gender: 'MALE',
      occupation: 'Appraiser',
      income: '12000000.00',
      role: UserRole.APPRAISER,
      branchScoped: true,
    },
    {
      email: 'cashier@gadaikanjaya.com',
      phone: '+628111111115',
      nik: '3171010101010005',
      fullName: 'Kasir Utama',
      gender: 'FEMALE',
      occupation: 'Kasir',
      income: '10000000.00',
      role: UserRole.CASHIER,
      branchScoped: true,
    },
    {
      email: 'warehouse@gadaikanjaya.com',
      phone: '+628111111116',
      nik: '3171010101010006',
      fullName: 'Petugas Gudang',
      gender: 'MALE',
      occupation: 'Warehouse',
      income: '7500000.00',
      role: UserRole.WAREHOUSE,
      branchScoped: true,
    },
    {
      email: 'auction@gadaikanjaya.com',
      phone: '+628111111117',
      nik: '3171010101010007',
      fullName: 'Admin Lelang',
      gender: 'MALE',
      occupation: 'Auction Admin',
      income: '10000000.00',
      role: UserRole.AUCTION_ADMIN,
      branchScoped: true,
    },
    {
      email: 'accountant@gadaikanjaya.com',
      phone: '+628111111118',
      nik: '3171010101010008',
      fullName: 'Akuntan Cabang',
      gender: 'FEMALE',
      occupation: 'Accountant',
      income: '15000000.00',
      role: UserRole.ACCOUNTANT,
      branchScoped: true,
    },
    {
      email: 'customer@test.com',
      phone: '+628123456789',
      nik: '3171010101010009',
      fullName: 'Budi Santoso',
      gender: 'MALE',
      occupation: 'Karyawan Swasta',
      income: '8500000.00',
      role: UserRole.CUSTOMER,
      branchScoped: false,
      withKycAndBank: true,
    },
  ];

  for (const u of seedUsers) {
    const existing = await prisma.user.findUnique({ where: { email: u.email } });
    if (existing) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { passwordHash, status: UserStatus.ACTIVE, emailVerifiedAt: existing.emailVerifiedAt ?? new Date() },
      });
      const hasRole = await prisma.userRoleAssignment.findFirst({
        where: { userId: existing.id, role: u.role },
      });
      if (!hasRole) {
        await prisma.userRoleAssignment.create({
          data: { userId: existing.id, role: u.role, branchId: u.branchScoped ? branch.id : null },
        });
      }
      continue;
    }

    await prisma.user.create({
      data: {
        email: u.email,
        phone: u.phone,
        passwordHash,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
        profile: {
          create: {
            nik: u.nik,
            fullName: u.fullName,
            birthPlace: 'Jakarta',
            birthDate: new Date('1990-05-15'),
            gender: u.gender,
            address: 'Jl. Sudirman No. 123',
            province: 'DKI Jakarta',
            city: 'Jakarta Pusat',
            district: 'Tanah Abang',
            village: 'Karet Tengsin',
            postalCode: '10220',
            occupation: u.occupation,
            employerName: 'PT Gadaikan Syariah Nusantara',
            monthlyIncome: u.income,
            isComplete: true,
            completedAt: new Date(),
          },
        },
        roles: {
          create: {
            role: u.role,
            branchId: u.branchScoped ? branch.id : null,
          },
        },
        ...(u.withKycAndBank
          ? {
              identityDocuments: {
                create: [
                  {
                    type: 'KTP',
                    documentNumber: u.nik,
                    fileUrl: '/uploads/kyc/seed-ktp.jpg',
                    verificationStatus: VerificationStatus.VERIFIED,
                    verifiedAt: new Date(),
                  },
                  {
                    type: 'SELFIE_WITH_KTP',
                    fileUrl: '/uploads/kyc/seed-selfie.jpg',
                    verificationStatus: VerificationStatus.VERIFIED,
                    verifiedAt: new Date(),
                  },
                ],
              },
              bankAccounts: {
                create: {
                  bankName: 'BSI',
                  accountNumber: '7123456789',
                  accountName: u.fullName,
                  isVerified: true,
                  isPrimary: true,
                },
              },
            }
          : {}),
      },
    });
  }

  console.log('Users ready (password: Password1234)');

  // 6. STORAGE LOCATIONS
  const storageLocations = [
    { code: 'R01-A1', name: 'Ruang 1 - Rak A Slot 1', room: 'Lantai 1', rack: 'A', shelf: '1', capacity: 100 },
    { code: 'R02-B1', name: 'Ruang 2 - Rak B Slot 1', room: 'Lantai 1', rack: 'B', shelf: '1', capacity: 100 },
    { code: 'R03-EMAS', name: 'Brankas Emas & Perhiasan', room: 'Lantai 2', rack: 'BRANKAS', shelf: '1', capacity: 50 },
    { code: 'R04-KDR', name: 'Gudang Kendaraan', room: 'Parkir Tertutup', rack: 'K', shelf: '1', capacity: 20 },
  ];

  for (const loc of storageLocations) {
    await prisma.storageLocation.upsert({
      where: { branchId_code: { branchId: branch.id, code: loc.code } },
      update: {},
      create: {
        branchId: branch.id,
        ...loc,
        isActive: true,
      },
    });
  }

  console.log('Storage Locations ready');

  // 7. ACCOUNTING PERIOD
  const currentYear = new Date().getFullYear();
  await prisma.accountingPeriod.upsert({
    where: { companyId_name: { companyId: company.id, name: `${currentYear}` } },
    update: {},
    create: {
      companyId: company.id,
      name: `${currentYear}`,
      startDate: new Date(`${currentYear}-01-01T00:00:00.000Z`),
      endDate: new Date(`${currentYear}-12-31T23:59:59.999Z`),
      status: 'OPEN',
    },
  });

  console.log('Accounting Period ready');
  console.log('Seed completed successfully!');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
