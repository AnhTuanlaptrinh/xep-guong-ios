# Hướng dẫn Xuất & Cài Đặt File `Xep-Guong-v1.0.ipa` Lên iPhone

Vì máy tính hiện tại chạy **Windows** (không có Xcode của Apple), kho dự án `d:\game` đã được cấu hình sẵn **Capacitor iOS** (`ios/App/`) và **GitHub Actions macOS (`macos-latest`)** để biên dịch ra nhị phân `arm64 Mach-O` thật và đóng gói thành **`Xep-Guong-v1.0.ipa`** hoàn toàn miễn phí.

---

## Bước 1: Đẩy mã nguồn lên GitHub để tự động build `.ipa` (chỉ làm 1 lần)

1. Tạo một kho (repository) mới trên [GitHub](https://github.com/new) (chế độ **Public** hoặc **Private** đều miễn phí). Không cần tick README hay `.gitignore` vì dự án đã tạo sẵn.
2. Mở PowerShell tại `d:\game` và chạy script đẩy 1 chạm:
   ```powershell
   .\scripts\push-github-build-ipa.ps1 -RepoUrl "https://github.com/TEN_TAI_KHOAN/xep-guong.git"
   ```
3. Vào tab **Actions** trên kho GitHub đó và chờ khoảng **3–5 phút** để workflow **Xếp Gương — Build iOS IPA** chạy xong trên máy ảo macOS (`Xcode`).
4. Sau khi hoàn tất, vào mục **Releases** (thẻ `v1.0.0-ios`) hoặc **Artifacts** (`Xep-Guong-v1.0-iOS-IPA`) để tải file **`Xep-Guong-v1.0.ipa`** về máy Windows.

---

## Bước 2: Cài `Xep-Guong-v1.0.ipa` vào iPhone từ Windows

### Cách 1: Dùng Sideloadly (Dễ nhất trên Windows, dùng Apple ID miễn phí)
1. Tải **Sideloadly** (bản Windows) và cài **iTunes** bản non-Microsoft Store + **iCloud** (theo hướng dẫn trên trang chủ Sideloadly để nhận USB iPhone).
2. Cắm iPhone vào máy tính bằng cáp USB (chọn **Tin cậy / Trust** trên iPhone).
3. Mở **Sideloadly**:
   - Kéo thả file **`Xep-Guong-v1.0.ipa`** vào biểu tượng IPA.
   - Nhập email **Apple ID** cá nhân của bạn vào ô *Apple Account* (không cần gói trả phí \$99/năm).
   - Bấm **Start** và nhập mật khẩu Apple ID + mã xác thực 2 lớp (nếu hỏi).
4. Trên iPhone sau khi cài xong:
   - Vào **Cài đặt → Cài đặt chung → Quản lý VPN & Thiết bị** → chọn tài khoản Apple ID của bạn → bấm **Tin cậy (Trust)**.
   - Nếu iOS 16+ yêu cầu bật chế độ nhà phát triển: vào **Cài đặt → Quyền riêng tư & Bảo mật → Chế độ nhà phát triển (Developer Mode)** → bật lên và khởi động lại iPhone theo hướng dẫn.

> **Lưu ý Apple ID miễn phí:** Chứng chỉ cá nhân miễn phí có hiệu lực 7 ngày; Sideloadly hỗ trợ tự gia hạn qua Wi-Fi hoặc dùng **AltStore / SideStore** để tự động làm mới định kỳ ngay trên iPhone.

### Cách 2: Dùng AltStore / SideStore / TrollStore
- Nếu iPhone đang cài **TrollStore** (chỉ định iOS tương thích): mở thẳng file `Xep-Guong-v1.0.ipa` bằng TrollStore để cài vĩnh viễn không cần gia hạn 7 ngày.
- Nếu dùng **AltStore / SideStore**: chia sẻ file `Xep-Guong-v1.0.ipa` vào iPhone và chọn mở bằng AltStore/SideStore để tự động ký và cài.

---

## Tùy chọn nâng cao (Nếu có chứng chỉ Apple Developer trả phí)
Workflow `.github/workflows/build-ios-ipa.yml` đã hỗ trợ sẵn 4 GitHub Repository Secrets:
- `IOS_P12_BASE64`: Chuỗi base64 của chứng chỉ `.p12`
- `IOS_P12_PASSWORD`: Mật khẩu file `.p12`
- `IOS_MOBILEPROVISION_BASE64`: Chuỗi base64 của file `.mobileprovision` cho Bundle ID `com.daokinhmau.puzzle`
- `IOS_TEAM_ID`: Apple Team ID (10 ký tự)

Khi có đủ 4 biến này, GitHub Actions sẽ tự động chuyển sang biên dịch và ký `.ipa` chính thức bằng chứng chỉ Apple của bạn.
