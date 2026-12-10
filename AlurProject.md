# Blueprint Alur Bisnis & Database Pegadaian Syariah Non-Riba 

**Panduan implementasi berdasarkan schema Prisma V2** Versi kerja: 24 September 2026 

Dokumen ini mengubah 71 poin alur bisnis menjadi acuan implementasi teknis: alur proses, status, service, tabel Prisma, kolom yang digunakan, validasi, transaction boundary, scheduler, audit, dan hubungan antar modul. 

## **0. Catatan Penting** 

Dokumen ini adalah blueprint teknis. Struktur Qardh, Rahn, Ujrah, biaya administrasi, wanprestasi, penyelesaian, dan lelang harus divalidasi oleh penasihat syariah, hukum, dan akuntansi yang memahami ketentuan yang berlaku sebelum sistem digunakan untuk transaksi nyata. 

## **1. Prinsip Arsitektur** 

- PawnApplication adalah aggregate/root untuk satu transaksi gadai. 

- UI → API/Controller → Service/Use Case → Business Rules → Prisma → PostgreSQL. 

- Jangan mengubah status PawnApplication secara langsung dari banyak endpoint; gunakan State Machine/Service. 

- Gunakan prisma.$transaction untuk proses kritis agar data tidak setengah tersimpan. 

- Fee yang sudah disepakati harus disnapshot agar perubahan tarif di masa depan tidak mengubah transaksi lama. 

- AuditLog berbeda dengan ApplicationStatusHistory: audit merekam perubahan data, status history merekam perjalanan status. 

- Payment berbeda dengan CashTransaction: payment adalah pembayaran kewajiban; cash transaction adalah pergerakan kas. 

- Valuation berbeda dengan ApplicationApproval: valuation menentukan nilai/taksiran; approval adalah keputusan. 

## **2. State Machine Utama** 

DRAFT → SUBMITTED → UNDER_REVIEW → APPROVED → WAITING_FOR_DELIVERY → ITEM_RECEIVED → AGREEMENT_SIGNED → DISBURSED → ACTIVE 

ACTIVE → PAID_OFF → selesai 

ACTIVE → DEFAULTED → SETTLEMENT → AUCTION → COMPLETED 

SUBMITTED/UNDER_REVIEW → REJECTED 

WAITING_FOR_DELIVERY → EXPIRED apabila melewati batas pengantaran. 

## **3. Kamus Tabel & Kolom** 

### **User** 

|Kolom|Kegunaan|
|---|---|
|id|Primarykeyuser.|
|email|Identitas login/email.|
|phone|Nomor telepon user.|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

|passwordHash|Hashpassword,bukanpassword asli.|
|---|---|
|status|Status akun:pending/active/dll.|
|createdAt / updatedAt|Audit waktu record.|



### **UserProfile** 

|Kolom|Kegunaan<br>i|
|---|---|
|id|Primarykey profile.|
|userId|Relasi ke User.|
|fullName|Nama legal customer.|
|identityNumber|Nomor identitas/NIK bila schema menyimpannya.|
|birthPlace / birthDate|Data identitas.|
|gender|Jenis kelamin.|
|address|Alamat.|
|occupation|Pekerjaan.|
|income<br>i|Datapenghasilan bila digunakan.<br>i|
|profilePhotoUrl|Fotoprofil.<br>i|
|isComplete|Penanda kelengkapanprofile.<br>i|
|completedAt|Waktuprofile dinyatakan lengkap.|



### **UserSession** 

|Kolom|Kegunaan|
|---|---|
|id|Session ID.|
|userId|Pemilik session.|
|tokenHash|Hash token/session.|
|ipAddress|IP saat login.|
|userAgent|Perangkat/browser.|
|expiresAt|Waktu session kedaluwarsa.|
|revokedAt|Waktu session dicabut.|



### **UserRoleAssignment** 

|Kolom|Kegunaan|
|---|---|
|id|ID assignment role.|
|userId|Userpenerima role.|
|roleId|Roleyangdiberikan.|
|branchId|Scope cabangbila role dibatasi cabang.|
|createdAt|Waktu assignment.|



### **IdentityDocument** 

|Kolom|Kegunaan|
|---|---|
|id|ID dokumen KYC.|
|userId|Pemilik dokumen.<br>i|
|type|KTP,selfie,atau tipe identitas lain.|
|documentNumber<br>i|Nomor dokumen bila relevan.<br>i|
|fileUrl<br>i|Lokasi file.<br>i|
|fileHash<br>i|Hash untuk integritas file.<br>i|
|verificationStatus|Pending/verified/rejected.|
|rejectionReason<br>i|Alasanpenolakan.<br>i|
|verifiedById<br>i|Admin/verifikator.<br>i|
|verifiedAt|Waktu verifikasi.|



### **EmergencyContact** 

|Kolom<br>Kegunaan|
|---|
|id<br>ID kontak darurat.|
|userId<br>Customer.|
|name<br>Nama kontak.|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

|relationship|Hubungan dengan customer.|
|---|---|
|phone|Nomor telepon.|
|address|Alamat bila digunakan.|



### **BankAccount** 

|Kolom|Kegunaan|
|---|---|
|id|ID rekening.|
|userId|Pemilik.|
|bankName|Nama bank.|
|accountNumber|Nomor rekening.|
|accountHolderName<br>i|Namapemilik rekening.<br>i|
|isVerified|Status verifikasi.|



### **Company** 

|Kolom<br>Kegunaan|
|---|
|id<br>ID badan usaha.|
|name<br>Namaperusahaan.|
|code<br>Kode internal.|
|status<br>Statusperusahaan.|



### **Branch** 

|Kolom|Kegunaan|
|---|---|
|id|ID cabang.|
|companyId|Perusahaan induk.|
|name|Nama cabang.|
|code|Kode cabang.|
|address|Alamat.|
|status|Status cabang.|



### **PawnApplication** 

|Kolom|Kegunaan|
|---|---|
|id|ID transaksigadai.|
|applicationNumber|Nomor transaksiyangtampil ke user.|
|customerId|Customerpemohon.|
|branchId|Cabang pemroses.|
|status|Status utama state machine.|
|submittedAt|Waktu submit.|
|approvedAt|Waktu approval.|
|completedAt|Waktu selesai.|
|rejectionReason|Alasanpenolakan.|
|createdAt / updatedAt|Audit waktu.|



### **PawnItem** 

|Kolom|Kegunaan|
|---|---|
|id|ID barang jaminan.|
|applicationId|Induk PawnApplication.|
|itemCode|Kode baranginternal.|
|category|Kategori.|
|name|Nama barang.|
|brand|Merek.|
|model|Model.|
|serialNumber|Nomor seri.|
|imei|IMEI bila elektronik.|
|year|Tahun.|
|condition|Kondisi ringkas.|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

conditionDescription Keterangan kondisi. 

### **PawnItemPhoto** 

|Kolom|Kegunaan|
|---|---|
|id|ID foto.|
|itemId|Barang.|
|type<br>i|FRONT/BACK/LEFT/RIGHT/SERIAL_NUMBER/<br>ACCESSORIES/DAMAGE/dll.<br>i|
|fileUrl<br>i|Lokasi file.<br>i|
|fileHash|Hash file.|
|createdAt|Waktu upload.|



### **Valuation** 

|Kolom|Kegunaan|
|---|---|
|id|IDpenilaian.|
|itemId|Barang yangdinilai.|
|appraiserId|Penilai.|
|marketValue|Estimasi nilaipasar.|
|collateralValue|Nilaijaminan internal.|
|maximumQardh|Batas maksimumqardh.|
|approvedQardh|Nilaiqardhyangdisetujuipada appraisal.|
|conditionScore|Skor kondisi bila digunakan.|
|notes|Catatan appraisal.|
|status|Pending/completed.|
|completedAt|Waktu selesai.|



### **ApplicationApproval** 

|Kolom|Kegunaan|
|---|---|
|id|ID keputusan.|
|applicationId|Pengajuan.|
|adminId|Pengambil keputusan.|
|decision|Approved/rejected.|
|approvedQardh|Nominalqardhyangdisetujui.|
|estimatedUjrah|Estimasi ujrah.|
|administrativeFee|Biaya administrasi.|
|notes|Catatan.|
|createdAt|Waktu keputusan.|



### **FeeRule** 

|Kolom|Kegunaan|
|---|---|
|id|ID aturan fee.|
|name|Nama tarif.|
|type|Jenis: UJRAH/ADMIN/dll.|
|calculationType|PER_DAY/PER_PERIOD/FLAT/dll.|
|amount/rate<br>f  f|Nilai tarif.|
|effectiveFrom / effectiveTo|Masa berlaku.|
|status|Aktif/nonaktif.|



### **FeeSnapshot** 

|Kolom|Kegunaan|
|---|---|
|id|ID snapshot.|
|applicationId/agreementId|Transaksi/akad.|
|name|Nama fee saat akad.|
|baseAmount|Basisperhitungan.|
|rate|Rateyangdigunakan.|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

|calculatedAmount|Nominal final.|
|---|---|
|calculatedAt|Waktu kalkulasi.|



### **Deadline** 

|Kolom|Kegunaan|
|---|---|
|id|ID deadline.|
|applicationId|Transaksi.|
|type|ITEM_DELIVERY/MATURITY/dll.|
|dueAt|Batas waktu.|
|status|Pending/expired/completed.|
|completedAt|Waktu terpenuhi.|



### **ApplicationStatusHistory** 

|Kolom|Kegunaan|
|---|---|
|id|ID history.|
|applicationId|Transaksi.|
|fromStatus|Status sebelumnya.|
|toStatus|Status baru.|
|changedById|Actor.|
|reason|Alasanperubahan.|
|createdAt|Waktuperubahan.|



### **Notification** 

|Kolom|Kegunaan<br>i|
|---|---|
|id|ID notifikasi.|
|userId|Penerima.|
|type|Jenis event.|
|title|Judul.|
|message|Isi.|
|readAt|Waktu dibaca.|
|createdAt|Waktu dibuat.|



### **ItemInspection** 

|Kolom|Kegunaan|
|---|---|
|id|ID inspeksi.|
|itemId|Barang.|
|applicationId|Transaksi.|
|type|INCOMING/OUTGOING/AUCTION/dll.|
|condition|Kondisi saat inspeksi.|
|description|Detail.|
|estimatedValue|Nilai bila diperlukan.|
|performedById|Petugas.|
|inspectedAt|Waktu inspeksi.|



### **ItemInspectionPhoto** 

|Kolom|Kegunaan|
|---|---|
|id|ID foto inspeksi.|
|inspectionId|Inspeksi.|
|fileUrl|Foto kondisi fisik.|
|fileHash|Hash.|
|type|Sisi/jenis foto.|
|createdAt|Waktu.|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

### **ItemHandover** 

|Kolom|Kegunaan|
|---|---|
|id|ID serah-terima.|
|applicationId|Transaksi.|
|itemId|Barang.|
|inspectionId|Inspeksi terkait.|
|operatorId<br>i|Petugas.<br>i|
|customerConfirmed<br>i|Konfirmasi customer.<br>i|
|operatorConfirmed|Konfirmasipetugas.|
|receivedAt|Waktu barangditerima.|



### **StorageLocation** 

|Kolom|Kegunaan|
|---|---|
|id|ID lokasi.|
|branchId|Cabang.|
|name|Nama ruang/rak/slot.|
|type|ROOM/RACK/SHELF/BOX/SLOT.|
|parentId|Hierarki lokasi.|
|status|Aktif/nonaktif.|



### **StorageAssignment** 

|Kolom|Kegunaan|
|---|---|
|id|IDpenempatan.|
|itemId|Barang.|
|locationId|Lokasi sekarang.|
|isCurrent|Penanda assignment aktif.|
|assignedAt|Mulai ditempatkan.|
|releasedAt|Waktu keluar.|



### **StorageMovement** 

|Kolom|Kegunaan|
|---|---|
|id|IDperpindahan.|
|itemId|Barang.|
|fromLocationId|Lokasi asal.|
|toLocationId|Lokasi tujuan.|
|type|IN/MOVE/OUT.|
|performedById|Petugas.|
|movedAt|Waktu.|
|reason|Alasan.|



### **AgreementTemplate** 

|Kolom|Kegunaan|
|---|---|
|id|ID template.|
|name|Nama template akad.|
|code|Kode template.|
|status|Aktif/nonaktif.|



### **AgreementTemplateVersion** 

|Kolom|Kegunaan|
|---|---|
|id|ID versi.|
|templateId|Template induk.|
|version|Nomor versi.|
|content<br>f|Isi template/payload dokumen.|
|effectiveFrom|Mulai berlaku.|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

createdAt Waktu. 

### **Agreement** 

|Kolom|Kegunaan|
|---|---|
|id|ID akad.|
|applicationId|Transaksi.|
|templateVersionId|Versi templateyangdipakai.|
|qardhAmount|Snapshotpokokqardh.|
|ujrahAmount|Snapshot ujrah.|
|administrativeFee|Snapshot admin.|
|totalRepaymentAmount|Total kewajiban.|
|startDate|Tanggal akad.|
|maturityDate|Jatuh tempo.|
|status|Draft/signed/active/dll.|
|documentUrl|Dokumen hasilgenerate bila ada.|



### **AgreementFee** 

|Kolom|Kegunaan|
|---|---|
|id|ID fee akad.|
|agreementId|Akad.|
|feeSnapshotId|Snapshot tarif.|
|name|Nama fee.|
|amount|Nominal fee di akad.|



### **AgreementSignature** 

|Kolom|Kegunaan|
|---|---|
|id|ID tanda tangan.|
|agreementId|Akad.|
|partyType|CUSTOMER/COMPANY/dll.|
|signerUserId|Userpenanda tangan bila ada.|
|signerName|Nama snapshot.|
|signatureType<br>i|Jenis signature.<br>i|
|signatureData/fileUrl|Data/file tanda tangan bila digunakan.|
|signedAt|Waktu tanda tangan.|



### **Disbursement** 

|Kolom|Kegunaan|
|---|---|
|id|IDpencairan.|
|applicationId/agreementId|Transaksi/akad.|
|amount|Nominal dicairkan.|
|method|CASH/BANK/dll.|
|status|Pending/paid/rejected.|
|paidAt|Waktu uangdiberikan.|



### **CashTransaction** 

|Kolom|Kegunaan|
|---|---|
|id|IDpergerakan kas.|
|branchId|Cabang.|
|type|DISBURSEMENT/PAYMENT/AUCTION/dll.|
|amount|Nominal.|
|referenceType|Jenis sumber transaksi.|
|referenceId|ID sumber transaksi.|
|createdById|Operator.|
|createdAt|Waktu.|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

### **Payment** 

|Kolom|Kegunaan|
|---|---|
|id|IDpembayaran.|
|applicationId/agreementId|Transaksi/akad.|
|customerId|Pembayar.|
|type|PRINCIPAL/UJRAH/ADMIN/etc.|
|amount|Nominal.|
|method|CASH/BANK/QRIS/etc.<br>i|
|status|Pending/verified/rejected.|
|referenceNumber<br>i|Nomor referensi.<br>i|
|verifiedById<br>i|Verifikator.|
|paidAt / verifiedAt|Waktu.|



### **PawnSettlement** 

|Kolom|Kegunaan|
|---|---|
|id|ID settlement.|
|applicationId|Transaksi.|
|principalDue|Pokok wajib dibayar.|
|ujrahDue|Ujrah wajib.|
|administrativeDue|Admin wajib.|
|totalDue|Total kewajiban.|
|principalPaid|Pokok terbayar.|
|ujrahPaid|Ujrah terbayar.|
|administrativePaid|Admin terbayar.|
|totalPaid|Total terbayar.|
|remainingAmount|Sisa.|
|settledAt|Waktu lunas.|



### **ItemRelease** 

|Kolom|Kegunaan|
|---|---|
|id|IDpelepasan barang.|
|itemId|Barang.|
|applicationId|Transaksi.|
|inspectionId|Inspeksi outgoing.|
|operatorId|Petugas.|
|customerConfirmed|Konfirmasi customer.|
|operatorConfirmed|Konfirmasipetugas.|
|releasedAt|Waktu keluar.|



### **Auction** 

|Kolom|Kegunaan|
|---|---|
|id|ID lelang.|
|auctionNumber|Nomor lelang.|
|branchId|Cabang.|
|title|Judul.|
|startAt|Mulai.|
|endAt|Selesai.|
|status|Draft/open/closed/etc.|



### **AuctionItem** 

|Kolom|Kegunaan|
|---|---|
|id|ID item lelang.|
|auctionId|Lelang.|
|pawnItemId|Barang jaminan.|
|startingPrice|Harga awal.|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

|reservePrice<br>i|Harga minimum bila digunakan.<br>i|
|---|---|
|finalPrice|Harga final.|
|winningBidId|Bidpemenang.|
|soldAt|Waktu terjual.|



### **AuctionBid** 

|Kolom|Kegunaan|
|---|---|
|id|ID bid.|
|auctionItemId|Item lelang.|
|bidderId|Penawar.|
|amount|Nilai bid.|
|status|Active/outbid/winning/invalid.|
|createdAt|Waktu bid.|



### **AuctionSettlement** 

|Kolom|Kegunaan|
|---|---|
|id|ID settlement lelang.|
|auctionItemId|Item.|
|winnerUserId|Pemenang.|
|winningAmount|Harga kemenangan.|
|status|Status settlement.|
|paymentStatus|Statuspembayaran.|
|deliveryStatus|Statuspenyerahan.|



### **AuctionPayment** 

|Kolom|Kegunaan|
|---|---|
|id|IDpembayaran lelang.|
|auctionSettlementId|Settlement.|
|amount|Nominal.|
|method|Metode.|
|referenceNumber|Referensi.|
|status|Pending/paid/rejected.|
|paidAt|Waktu bayar.|



### **AuditLog** 

|Kolom|Kegunaan|
|---|---|
|id|ID audit.|
|actorId|Pelaku.|
|action|CREATE/UPDATE/DELETE/APPROVE/etc.|
|entityType|Nama entitas.|
|entityId|ID entitas.|
|beforeData|Snapshot sebelumperubahan.|
|afterData|Snapshot sesudah.|
|ipAddress|IP bila tersedia.|
|createdAt|Waktu.|



### **AccountingEntry** 

|Kolom|Kegunaan|
|---|---|
|id|IDjurnal.|
|branchId|Cabang.|
|referenceType|Sumber transaksi.|
|referenceId|ID sumber.|
|accountId|Akun.|
|debit|Nilai debit.|
|credit|Nilai credit.|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

|description|Keterangan.|
|---|---|
|createdAt|Waktu.|



### **ChartOfAccount** 

|Kolom|Kegunaan|
|---|---|
|id|ID akun.|
|code|Kode akun.|
|name|Nama akun.|
|type|Asset/Liability/Income/Expense/etc.|
|status|Aktif/nonaktif.|



### **AccountingPeriod** 

|Kolom|Kegunaan|
|---|---|
|id|IDperiode.|
|companyId|Perusahaan.|
|periodStart /periodEnd|Rentang periode.|
|status|Open/closed.|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

## **4. Alur Implementasi 71 Poin** 

|No / Modul<br>|Proses<br>|Table utama<br>|Logika inti<br>|
|---|---|---|---|
|01. Registrasi User|User mengisi<br>email/phone/password.|User, UserSession|Buat User; status awal<br>pending; verifikasi identitas<br>dilakukan di tahapKYC.|
|02. Login|User login dan memperoleh<br>session.|User, UserSession|Validasi credential; buat<br>session; jangan simpan<br>passwordplaintext.|
|03. Profile|Customer melengkapi data<br>pribadi.|UserProfile|Set isComplete hanya<br>setelah field wajib lolos<br>validasi.|
|04. KYC Upload|KTP dan selfie identitas<br>diunggah.|IdentityDocument|Simpan fileUrl/fileHash;<br>statuspending.|
|05. KYC Verification|Admin memverifikasi atau<br>menolak.|IdentityDocument,<br>AuditLog, Notification|Jika verified, customer<br>dapat melanjutkan; jika<br>rejected,simpan alasan.|
|06. Bank Account|Rekening disimpan bila fitur<br>transfer digunakan.|BankAccount|Verifikasi pemilik rekening.|
|07. Create Pawn|Customer mulai pengajuan.|PawnApplication|Buat nomor aplikasi; status<br>DRAFT.|
|08. Add Item|Customer memasukkan<br>detail barang.|PawnItem|Satu application dapat<br>memiliki satu/lebih item<br>sesuai aturan schema.|
|09. Upload Photos|Foto<br>depan/belakang/kiri/kanan/<br>serial/kondisi.|PawnItemPhoto|Validasi minimal foto<br>sebelum submit.|
|10. Submit|Customer mengirim<br>pengajuan.<br>f|PawnApplication,<br>ApplicationStatusHistory,<br>Notification|Validasi<br>KYC/profile/item/photos;<br>status SUBMITTED.|
|11. Admin Review|Staff mengambil pengajuan.|PawnApplication,<br>ApplicationStatusHistory,<br>AuditLog|Status UNDER_REVIEW;<br>catat actor.|
|12. Appraisal|Appraiser menilai barang.|Valuation|Hitung marketValue,<br>collateralValue,<br>maximumQardh.|
|13. Approval|Admin memutuskan.|ApplicationApproval|Simpan approvedQardh<br>dan keputusan.|
|14. Fee Calculation|Sistem menghitung<br>ujrah/admin.|FeeRule, FeeSnapshot|Gunakan rule yang efektif;<br>snapshot hasil.|
|15. Approved|Pengajuan disetujui.|PawnApplication, Deadline,<br>Notification,<br>ApplicationStatusHistory|Status<br>WAITING_FOR_DELIVERY;<br>deadline 3 hari sesuai<br>kebijakan bisnis.|
|16. Delivery|Customer datang<br>membawa barang.|PawnApplication,<br>PawnItem|Cari berdasarkan<br>applicationNumber.|
|17. Incoming Inspection|Petugas memeriksa fisik<br>barang.|ItemInspection,<br>ItemInspectionPhoto|Bandingkan dengan<br>data/fotopengajuan.|
|18. Handover|Barang resmi diterima.|ItemHandover, AuditLog|Kedua pihak<br>mengonfirmasi.|
|19. Storage|Barang ditempatkan di<br>gudang.|StorageLocation,<br>StorageAssignment,<br>StorageMovement|i<br>Assignment menunjukkan<br>posisi sekarang; movement<br>menyimpan histori.|
|20. Agreement|Akad dibuat dari template<br>versi aktif.|Agreement,<br>AgreementTemplateVersion<br>,AgreementFee|Snapshot nominal dan<br>tanggal.|
|21. Signature|Customer/staff<br>menandatangani.|AgreementSignature|Setiap pihak punya record<br>signature.|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

|22. Disbursement|Pencairan disiapkan.|Disbursement|Nominal harus sama<br>dengan<br>approved/disbursement<br>amountyangsah.|
|---|---|---|---|
|23. Cash|Uang cash benar-benar<br>keluar.|CashTransaction|Catat arus kas dan<br>referensi.|
|24. Accounting|Jurnal dibuat.|AccountingEntry,<br>ChartOfAccount|Gunakan mapping akun<br>yangdisetujui akuntan.|
|25. Activate|Transaksi menjadi aktif.|PawnApplication,<br>ApplicationStatusHistory,<br>Notification|Status ACTIVE setelah<br>prasyarat pencairan<br>terpenuhi.|
|26. Customer Dashboard|Customer melihat<br>kewajiban.|PawnApplication,<br>Agreement, Payment,<br>PawnSettlement,Deadline|Tampilkan snapshot akad<br>dan outstanding.|
|27. Payment|Customer membayar.|Payment|Status awal pending;<br>simpan metode/referensi.|
|28. Verify Payment|Operator memverifikasi.|Payment, CashTransaction,<br>AuditLog|Jangan menganggap lunas<br>sebelum verifikasi.|
|29. Update Settlement|Saldo diperbarui.|PawnSettlement|Update<br>paid/due/remaining.|
|30. Paid Off|Kewajiban selesai.|PawnSettlement,<br>PawnApplication|Set settledAt; status<br>PAID_OFF.|
|31. Outgoing Inspection|Barang diperiksa sebelum<br>dikembalikan.|ItemInspection,<br>ItemInspectionPhoto|Dokumentasikan kondisi<br>keluar.|
|32. Release|Barang dikembalikan ke<br>customer.|ItemRelease,<br>StorageAssignment,<br>StorageMovement|Konfirmasi kedua pihak.|
|33. Maturity Reminder|Scheduler mengirim<br>pengingat.|Deadline, Notification|Contoh H-7/H-3/H-1 sesuai<br>kebijakan.|
|34. Default Detection|Scheduler mendeteksi<br>keterlambatan.|Deadline, PawnApplication|Transisi mengikuti aturan<br>akad dan hukum; jangan<br>langsunglelang.|
|35. Default Notice|Customer diberi<br>pemberitahuan.|Notification, AuditLog|Simpan bukti notifikasi bila<br>diperlukan.|
|36. Settlement|Sistem menghitung<br>kewajibanpenyelesaian.|PawnSettlement|Terapkan aturan yang<br>sudah divalidasi.|
|37. Auction Create|Jika syarat terpenuhi, buat<br>lelang.|Auction|Buat nomor lelang dan<br>jadwal.|
|38. Auction Item|Barang dimasukkan ke<br>lelang.|AuctionItem|Hubungkan ke PawnItem.|
|39. Bidding|Peserta mengajukan bid.|AuctionBid|Validasi status lelang,<br>bidder, increment, dan<br>aturan lainnya.|
|40. Outbid Notification|Bidder diberi tahu jika kalah<br>bid.|AuctionBid, Notification|Jangan bocorkan informasi<br>yangdilarangaturan lelang.|
|41. Close Auction|Lelang ditutup.|Auction, AuctionItem|Set final price/winning bid<br>sesuai aturan.|
|42. Winner Settlement|Pemenang dicatat.|AuctionSettlement|Simpan winner dan winning<br>amount.|
|43. Auction Payment|Pemenang membayar.|AuctionPayment|Verifikasi sebelum barang<br>dilepas.|
|44. Auction Delivery|Barang diserahkan ke<br>pemenang.|ItemInspection,<br>StorageMovement,<br>StorageAssignment,<br>AuctionSettlement|Pastikan payment sudah<br>paid.|
|45. Complete|Lelang/transaksi ditutup.|AuctionSettlement,<br>AuctionItem,<br>PawnApplication|Catat completion.|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

|46. Audit|Setiap perubahan kritis<br>diaudit.|AuditLog|Simpan<br>actor/action/entity/before/a<br>fter.|
|---|---|---|---|
|47. Status History|Perjalanan status direkam.|ApplicationStatusHistory|Setiap transisi harus<br>memiliki actor/reason.|
|48. Permissions|Akses dibatasi role/cabang.<br>f|UserRoleAssignment|Server-side authorization<br>wajib.|
|49. Branch Scope|Data staff dibatasi cabang<br>bila aturan demikian.|Branch,<br>UserRoleAssignment,<br>PawnApplication|Jangan hanya<br>mengandalkan filter<br>frontend.|
|50. Fee Snapshot|Tarif transaksi dibekukan.|FeeSnapshot,<br>AgreementFee|Perubahan FeeRule tidak<br>mengubah akad lama.|
|51. Agreement Versioning|Dokumen akad dibekukan<br>berdasarkan versi.|AgreementTemplate,<br>AgreementTemplateVersion<br>,Agreement|Akad lama tetap menunjuk<br>versi yang digunakan.|
|52. File Integrity|File penting diberi hash.|IdentityDocument,<br>PawnItemPhoto,<br>ItemInspectionPhoto|Bisa digunakan untuk<br>integritas/anti perubahan.|
|53. Cash Control|Arus kas dicatat terpisah<br>daripayment.|CashTransaction,<br>Disbursement,Payment|Mendukung rekonsiliasi<br>kas.|
|54. Accounting Control|Jurnal direferensikan ke<br>transaksi.|AccountingEntry,<br>ChartOfAccount|Gunakan double-entry bila<br>desain akuntansi<br>menerapkannya.|
|55. Transaction Boundary|Proses kritis dilakukan<br>atomik.|Semua tabel terkait|Gunakan prisma.<br>$transaction.|
|56. Idempotency|Endpoint uang harus aman<br>terhadap retry.|Disbursement, Payment,<br>CashTransaction|Gunakan<br>referenceNumber/idempot<br>encykeyunik.|
|57. Deadline 3 Hari|Approval memberi batas<br>customer menyerahkan<br>barang.|Deadline|Jika lewat, EXPIRED dan<br>pengajuan ulang sesuai<br>aturan.|
|58. Agreement Print|Dokumen siap cetak dari<br>data akad.|Agreement, AgreementFee,<br>signatures|Tidak membuat dokumen<br>manual baru di loket.|
|59. Cashier Flow|Kasir memeriksa agreement<br>signed dan approval.|Agreement, Disbursement,<br>CashTransaction|Tidak boleh cair jika<br>prasyarat belum lengkap.|
|60. Warehouse Flow|Gudang hanya memproses<br>item yang sah diterima.|ItemHandover,<br>StorageAssignment,<br>StorageMovement|Pisahkan receiving dan<br>release.|
|61. Appraiser Flow|Appraiser hanya<br>membuat/mengubah<br>valuation sesuai<br>permission.|Valuation, AuditLog|Approval nominal final<br>tetap berada pada role yang<br>berwenang.|
|62. Auction Admin Flow|Auction admin mengelola<br>auction lifecycle.|Auction, AuctionItem,<br>AuctionBid|Akses dibatasi role.|
|63. Payment Allocation|Pembayaran harus punya<br>alokasi jenis.|Payment, PawnSettlement|Pisahkan<br>principal/ujrah/admin<br>sesuai desain akad.|
|64. Balance Calculation|Outstanding dihitung dari<br>sumber transaksi yang<br>konsisten.|PawnSettlement, Payment|Hindari angka saldo yang<br>ditulis manual tanpa<br>sumber.|
|65. Notifications|Event penting menghasilkan<br>notifikasi.|Notification|Gunakan event/service,<br>bukan UI semata.|
|66. Reporting|i<br>Dashboard mengambil data<br>read-model/query<br>terstruktur.|PawnApplication, Payment,<br>Auction, CashTransaction,<br>AccountingEntry|Hindari query berat yang<br>bercampur business<br>mutation.|
|67. Security<br>68. Data Retention|KYC dan dokumen sensitif<br>harus dibatasi.<br>Dokumen transaksi tidak|IdentityDocument, photos,<br>Agreement<br>Semua record transaksi|Gunakan authorization dan<br>storage access control.<br>Gunakan|



Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

||boleh hilang saat transaksi<br>selesai.||soft-delete/retention policy<br>sesuai kebutuhan hukum.|
|---|---|---|---|
|69. Reconciliation|Kas, payment,<br>disbursement, dan<br>accountingdirekonsiliasi.|CashTransaction, Payment,<br>Disbursement,<br>AccountingEntry|Buat laporan selisih.|
|70. Scheduler|Job berjalan periodik untuk<br>deadline/maturity/auction.|Deadline, Auction,<br>Notification|Job harus idempotent.|
|71. Completion|Transaksi ditutup setelah<br>semua proses selesai.|PawnApplication,<br>PawnItem,<br>Settlement/Auction|Jangan menghapus histori;<br>tutup status dan<br>pertahankan audit.|



## **5. Endpoint / Service Matrix** 

|Endpoint|Service/Use Case|Tableyangdisentuh|
|---|---|---|
|POST /auth/register|AuthService.registerUser|User|
|POST /auth/login<br>i|AuthService.loginUser<br>i|User,UserSession<br>i|
|PUT /profile|CustomerService.updateProfile|UserProfile|
|POST /kyc/documents|KycService.submitIdentityDocument|IdentityDocument|
|POST /kyc/:id/verify|KycService.verifyIdentityDocument|IdentityDocument, AuditLog,<br>Notification|
|POST /pawn|PawnService.createApplication|PawnApplication|
|POST /pawn/:id/items|PawnService.addItem|PawnItem|
|POST /pawn/items/:id/photos|PawnService.addPhoto|PawnItemPhoto<br>i|
|POST /pawn/:id/submit|PawnService.submitApplication|PawnApplication,History,Notification|
|POST /pawn/:id/review|PawnReviewService.startReview|PawnApplication,History,AuditLog|
|POST /pawn/items/:id/valuation|ValuationService.completeValuation|Valuation|
|POST /pawn/:id/approve|ApprovalService.approve|Approval, FeeSnapshot, Deadline,<br>History,Notification,Audit|
|POST /pawn/:id/reject|ApprovalService.reject|Approval,History,Notification,Audit|
|POST /pawn/:id/receive|HandoverService.receive|Inspection,Handover,Storage|
|POST /pawn/:id/agreement|AgreementService.create|Agreement,AgreementFee|
|POST /agreement/:id/sign|AgreementService.sign|AgreementSignature,Agreement|
|POST /pawn/:id/disburse|DisbursementService.execute|Disbursement, CashTransaction,<br>AccountingEntry|
|POST /pawn/:id/payments|PaymentService.create|Payment|
|POST /payments/:id/verify|PaymentService.verify|Payment, CashTransaction,<br>AccountingEntry,Settlement|
|POST /pawn/:id/settle|SettlementService.settle|Settlement, Inspection, Release,<br>Storage|
|POST /auctions|AuctionService.create|Auction|
|POST /auctions/:id/items|AuctionService.addItem|AuctionItem<br>i|
|POST /auction-items/:id/bids|AuctionService.placeBid|AuctionBid,Notification|
|POST /auctions/:id/close|AuctionService.close|i<br>Auction, AuctionItem,<br>AuctionSettlement|
|POST /auction-settlements/:id/pay|AuctionService.verifyPayment|AuctionPayment,CashTransaction|
|POST /auction-settlements/:id/deliver|AuctionService.releaseItem|Inspection, StorageMovement,<br>AuctionSettlement|



## **6. Transaction Boundary yang Wajib** 

### **Approval** 

ApplicationApproval + FeeSnapshot + PawnApplication status + Deadline + StatusHistory + Notification + AuditLog. 

Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

### **Receive Item** 

ItemInspection + ItemInspectionPhoto + ItemHandover + StorageAssignment + StorageMovement + status/history. 

### **Agreement Signing** 

AgreementSignature + Agreement status + status/history + audit. 

### **Disbursement** 

Disbursement + CashTransaction + AccountingEntry + PawnApplication status + history + notification. 

### **Payment Verification** 

Payment + CashTransaction + AccountingEntry + PawnSettlement + notification + audit. 

### **Settlement/Release** 

PawnSettlement + PawnApplication + ItemInspection + ItemRelease + StorageAssignment + StorageMovement + history + audit. 

### **Auction Close** 

Auction + AuctionItem + winning AuctionBid + AuctionSettlement + notifications. 

### **Auction Payment/Delivery** 

AuctionPayment + CashTransaction + AccountingEntry + inspection + storage movement + AuctionSettlement. 

## **7. Scheduler / Background Jobs** 

- delivery-deadline-checker: cari WAITING_FOR_DELIVERY yang melewati Deadline ITEM_DELIVERY → EXPIRED + history + notification + audit. 

- maturity-reminder: kirim pengingat berdasarkan maturityDate/Deadline. 

- default-checker: identifikasi transaksi lewat jatuh tempo sesuai grace period dan aturan yang telah divalidasi. 

- auction-scheduler: buka/tutup auction sesuai startAt/endAt. 

- notification-dispatcher: kirim notifikasi pending jika sistem memakai queue. 

- reconciliation-job: cocokkan Payment, CashTransaction, Disbursement, dan AccountingEntry. 

## **8. Checklist Implementasi** 

- Prisma schema + migration 

- Seed Company/Branch/Role/Permission/ChartOfAccount/AgreementTemplate 

- Authentication + session 

- RBAC + branch scope 

- KYC workflow 

- Customer profile completeness 

- Pawn application + item + photo upload 

- Valuation workflow 

- Approval + fee engine 

- Deadline 3 hari 

- Incoming inspection + handover 

- Warehouse/storage 

- Agreement generation + versioning + signature 

- Disbursement + cash control 

- Payment + allocation + settlement 

- Outgoing inspection + item release 

Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

- Maturity/default scheduler 

- Auction + bid + winner + payment + delivery 

- Accounting journal 

- Notification 

- Audit log 

- Reports/dashboard 

- Idempotency dan concurrency control 

- Automated tests untuk state transition dan money flow 

## **9. Prinsip Keamanan & Konsistensi Data** 

- Semua operasi yang mengubah uang harus server-side dan terotorisasi. 

- Jangan percaya nominal dari frontend; server mengambil nilai approved/snapshot dari database. 

- Gunakan Decimal/Decimal.js atau tipe database yang tepat untuk uang; jangan gunakan floating point untuk nominal transaksi. 

- Gunakan unique constraint untuk applicationNumber, auctionNumber, referenceNumber, dan idempotency key yang relevan. 

- Pastikan dua request pembayaran/pencairan yang bersamaan tidak menggandakan transaksi. 

- Dokumen KYC jangan dibuat public URL tanpa kontrol akses. 

- Jangan menyimpan password, PIN, atau secret dalam AuditLog. 

- Semua perubahan status penting harus melalui state transition yang tervalidasi. 

- Gunakan soft-delete/retention policy untuk record yang dibutuhkan audit. 

Blueprint Pegadaian Syariah Non-Riba — Acuan Implementasi Teknis 

