# Đảo Kính Màu (Glass Isle)

Từ điển thuật ngữ miền cho trò chơi giải đố chia lưới kính màu theo phong cách Shikaku, chạy ngoại tuyến trên Android.

## Ngôn ngữ miền (Language)

**Sheet**:
Tấm kính biển hình lưới chữ nhật gồm các **Cell** sắp theo hàng và cột mà người chơi phải cắt kín thành nhiều **Pane**.
_Avoid_: Grid, level matrix, map

**Cell**:
Một ô vuông đơn vị trên **Sheet**, có thể chứa tối đa một **Clue** hoặc để trống.
_Avoid_: Tile, square, block

**Fixed Wall**:
Đường viền dày cố định nằm giữa hai **Cell** kề nhau, ngăn không cho bất kỳ **Pane** nào đi qua hoặc bao gồm cả hai ô ở hai phía của vách.
_Avoid_: Barrier, border line, obstacle

**Clue**:
Ký hiệu gợi ý nằm cố định bên trong một **Cell** (chữ số diện tích, ngôi sao, mặt trời hoặc mặt trăng) làm điều kiện ràng buộc cho **Pane** chứa nó.
_Avoid_: Hint, icon, marker

**Pane**:
Một mảnh kính liên thông gồm một hoặc nhiều **Cell** do người chơi vẽ bằng một nét kéo ngón tay; các **Pane** không được chồng lấn nhau và có thể mang trạng thái **Lock Pane**.
_Avoid_: Region, piece, selection, polygon

**Lock Pane**:
Chế độ khóa bảo vệ một **Pane** đã đặt bằng viền đồng kép và biểu tượng ổ khóa (kích hoạt qua giữ lâu ~320ms hoặc nút `Khóa`/`Unlock` trên thanh công cụ chỉnh sửa); ngăn mọi nét vẽ đè, cắt tỉa, kéo chỉnh sửa hay xóa toàn bảng (`clearBoard`), và chỉ bị **Gợi ý** (`applyHint`) gỡ bỏ như phương án cuối cùng nếu mảnh khóa sai đang chặn lời giải.
_Avoid_: Freeze region, pin tile, static block

**Free-Edit Reshape**:
Cơ chế chạm chọn trực tiếp một **Pane** chưa khóa để chỉnh sửa tại chỗ mà không cần vẽ lại từ đầu: kéo cạnh/ô để mở rộng hoặc thu gọn (`startReshapeStroke` / `extendReshapeStroke` / `endReshapeStroke`), chạm ô rìa để cắt bớt (`trimSelectedCell`, chặn cắt ô làm đứt đoạn hoặc phá hình chữ nhật), hoặc thao tác trên thanh công cụ nổi (`Khóa` / `Xóa mảnh` / `Xong`).
_Avoid_: Resize handle, node edit, drag-move

**Rule Card**:
Thẻ quy tắc hiển thị phía trên **Sheet**, quy định điều kiện hợp lệ bắt buộc cho mọi **Pane** trên màn chơi đó (gồm 8 nhóm: số diện tích & chữ nhật, hình mẫu cố định, **One-Shape Rule**, ngôi sao, cặp mặt trời – mặt trăng, **Shape Palette**, **Shape Quota** và **Freeform Mix**).
_Avoid_: Level type, mode rule

**Shape Footprint**:
Hình dạng hình học chuẩn hóa của một **Pane** sau khi tịnh tiến về gốc tọa độ, cho phép xoay hoặc lật tùy theo quy định của **Rule Card**.
_Avoid_: Polyomino mask, geometry signature

**One-Shape Rule**:
Loại **Rule Card** trưng bày nhiều **Shape Footprint** ứng viên, nhưng chỉ tồn tại duy nhất một hình có thể lát kín toàn bộ **Sheet** hợp lệ; mọi **Pane** đã đặt phải cùng tuân theo một hình giống nhau.
_Avoid_: Multi-shape rule, shape picker

**Shape Palette**:
Loại **Rule Card** cho phép người chơi tự do kết hợp nhiều **Shape Footprint** từ danh sách hình mẫu hợp lệ (có hỗ trợ xoay/lật) để lát kín **Sheet**.
_Avoid_: Any-shape rule, free pool

**Shape Quota**:
Loại **Rule Card** (*Định Mức Mảnh Gương*) quy định chính xác số lượng bắt buộc phải đặt cho từng **Shape Footprint** trong bộ sưu tập hình mẫu (ví dụ: 2 hình `L3`, 3 hình `I3`); đây là luật duy nhất hiển thị tiến độ `placed/required` (`.quota-count`) và trạng thái đạt mức (`.is-met` / `.is-completed`).
_Avoid_: Shape counter, inventory puzzle

**Freeform Mix**:
Loại **Rule Card** vẽ tự do (**Freeform Brush**), cho phép tạo cả các đa giác gấp khúc miễn là mỗi **Pane** khớp đúng diện tích số bên trong (hoặc kết hợp vừa khớp số diện tích vừa thuộc tập hình mẫu cho phép).
_Avoid_: Irregular Shikaku, free area

**Shore**:
Một vùng biển gồm 15 màn chơi theo chủ đề chung, gắn với một khung cửa sổ **Mosaic** lớn có 15 ô kính tương ứng. Chiến dịch gồm **40 Shore** (tổng **600 màn chơi**) với đường cong độ khó dạng sóng từ `1★` đến **Master Difficulty (`4★`)**.
_Avoid_: Chapter, world, pack

**Master Difficulty (`4★`)**:
Cấp độ khó cao nhất (`'master'`, hiển thị `4★` bằng biểu tượng sao SVG) bên cạnh `1★`–`3★` (`easy`, `medium`, `hard`), mở rộng kích thước **Sheet** lên `8×8`–`9×9` (bao gồm tùy chọn `9x9` trong Endless), tăng diện tích mục tiêu và mật độ **Fixed Wall** theo sóng độ khó của **40 Shore (600 màn)**.
_Avoid_: Expert mode, nightmare tier

**Mosaic**:
Bức tranh cửa sổ kính màu hoàn chỉnh của một **Shore** hoặc của một **Sheet** khi toàn bộ các **Pane** đều hợp lệ và lấp kín không còn chỗ trống.
_Avoid_: Completed screen, gallery

**Daily Glass**:
Màn chơi thử thách mỗi ngày theo lịch địa phương với độ khó tăng dần từ đầu tuần (`1★` Thứ Hai/Ba) đến cuối tuần (`3★` Thứ Bảy, `4★` Chủ Nhật), hoàn toàn ngoại tuyến.
_Avoid_: Daily quest, daily challenge

**Streak**:
Số ngày liên tiếp gần nhất mà người chơi đã hoàn thành **Daily Glass**.
_Avoid_: Combo, chain

**Hint Economy**:
Hệ thống quản lý số dư **Gợi ý** (`hintBalance`) hoàn toàn ngoại tuyến trong `SaveStore`: khởi tạo `5` lượt, tự động cộng dồn `+5` mỗi ngày mới theo lịch địa phương (`checkAndGrantDailyHints`, không giới hạn trần), thưởng `+1` cho mỗi màn giải lần đầu (`rewardHintForFirstSolve` ở Campaign, **Daily Glass** hoặc Endless), trừ `1` khi dùng (`consumeHint`) và chặn kích hoạt khi số dư bằng `0`.
_Avoid_: Coin shop, energy bar, IAP hints

**Interactive Tutorial**:
Lớp hướng dẫn tân thủ 3 bước tương tác trực tiếp (`InteractiveTutorialOverlay`) chạy trên **Sheet** cát-tế độc lập (`PuzzleSession` cô lập, không làm thay đổi `hintBalance`, `solvedIds` hay `inProgress` thật): Bước 1 kéo Khung Hình chữ nhật đa dòng, Bước 2 chạm chọn, chỉnh sửa & **Lock Pane**, Bước 3 dùng thử **Gợi ý** kèm hiệu ứng `+1` xem trước; hỗ trợ nút `Bỏ qua` và nút hỗ trợ tiếp cận.
_Avoid_: Static help dialog, walkthrough popup

**Gesture Guide**:
Thư viện hướng dẫn cử chỉ toàn cục (`GestureGuideModal`) mở từ nút `?` trên tất cả các màn hình (tự động chọn tab tương ứng qua `getGuideTabForPuzzle` khi đang chơi), tích hợp 4 video `.webm` 60fps nhúng cục bộ (`gesture-rect.webm`, `gesture-freeform.webm`, `gesture-edit-lock.webm`, `gesture-rules.webm`) cùng `<canvas>` 60fps dự phòng tự động và nút phát lại **Interactive Tutorial**.
_Avoid_: Online video help, external manual

**Pencil Marks (`Nháp ×`)**:
Công cụ đánh dấu nháp tạm thời (`×`) trên từng **Cell** (không làm thay đổi trạng thái **Pane** hay lời giải), hỗ trợ người chơi ghi chú ranh giới loại trừ trước khi cắt kính và xóa nhanh toàn bộ dấu nháp khi cần.
_Avoid_: Note pencil, candidate dots

**Shape Suggestion Tray**:
Khay gợi ý **Shape Footprint** (`.suggestion-tray`, nút thu gọn/mở rộng `[data-toggle-suggestions="1"]`) tự động mở trong `endless`, `quick_play` và các màn vẽ tự do (`freeform`) ở cả 5 chế độ chơi (`campaign`, `daily`, `endless`, `expedition`, `quick_play`), đồng thời dùng chung cơ chế nâng cấp chip tương tác trên `.shape-bank` và `.quota-bank`. Trên `.suggestion-tray` (`freeform_mix`, `star`, `sun_moon`, `number_rect`) và `.shape-bank` (`shape_fixed`, `one_shape`, `shape_palette`), khay chỉ gợi ý các hình dạng khả dĩ có thể xuất hiện (`requiredCount: null`, `completed: false`), tuyệt đối không hiển thị nhãn đếm (`.suggestion-chip-count`, `.shape-chip-count`), không áp dụng `.is-completed` và không đọc lộ số lượng trong `aria-label`; chỉ **Shape Quota** (`shape_quota`, `.quota-bank`) hiển thị `placed/required` qua `.quota-count`. Các màn dùng `.suggestion-tray` có lời giải trộn thêm tất định `1–2` mảnh khả dĩ hợp lệ (cùng `cellCount`, đặt lọt ít nhất 1 vị trí hợp lệ trên bàn trống), sắp xếp cố định theo `(cellCount, canonicalKey)` và cache bằng `WeakMap` (`< 5ms` trên `9×9`). Khung DOM khay được `BoardView` khởi tạo 1 lần theo `puzzle.id` và cập nhật tại chỗ (in-place) để bảo toàn vị trí cuộn ngang (`trayScrollLeft` / `scrollLeft`) và mục đang chọn (`selectedSuggestShapeId` / `.is-selected-chip`) qua các thao tác vẽ, chỉnh sửa, xóa, `Undo`/`Redo` và thu gọn/mở rộng.
_Avoid_: Shape hint bar, auto-solver tray, solution spoiler

**Ghost Candidate Preview**:
Bóng xem trước vị trí đặt hợp lệ (`.ghost-preview-shape` trên lớp phủ SVG `.panes-overlay` kèm bộ đếm `.ghost-preview-badge` xoay vòng `1/N → 2/N → ...`), kích hoạt khi chạm chip `[data-suggest-shape]` (đồng thời đánh dấu `.is-selected-chip` qua `selectedSuggestShapeId`) hoặc chạm vào một **Clue** chưa được phủ mảnh trên **Sheet** (trừ thao tác đặt mảnh đơn `1×1` tường minh); hoàn toàn miễn phí, không tiêu tốn `hintBalance`, bảo toàn đánh giá `3★`, và tự động xóa `.ghost-preview-shape` trên lưới khi kéo vẽ, đặt/chỉnh/xóa/chọn/khóa **Pane**, bật **Pencil Marks**, nhấn nút điều khiển (`Undo`/`Redo`/`Clear`/`Hint`) hoặc quay lại (trong khi vẫn giữ nguyên `.is-selected-chip` trên khay).
_Avoid_: Paid hint preview, draft ghost, snap silhouette

**Glass Workshop (`Xưởng Kính`)**:
Trình thiết kế màn chơi tùy biến hoàn toàn ngoại tuyến (tối đa 50 màn lưu trong `SaveStore`), cho phép tô nhóm mảnh, dựng **Fixed Wall**, chọn **Rule Card**, kiểm tra hợp lệ và xuất/nhập mã chia sẻ ngoại tuyến chuẩn `DKM1:...`.
_Avoid_: Level editor, map maker

**Glass Gallery (`Phòng Kính`)**:
Không gian trưng bày toàn bộ cửa sổ **Mosaic** đã hoàn thành kèm chế độ **Đèn nền** (*Backlight*) thắp sáng kính màu, kết hợp bảng **Thành tựu** (12 danh hiệu nghệ nhân thưởng **Gợi ý** và mở khóa 2 bảng màu hiếm `ruby` & `aurora`).
_Avoid_: Trophy room, museum screen

**Lighthouse Expedition (`Viễn Chinh Hải Đăng`)**:
Chế độ thử thách chuỗi liên hoàn nhiều chặng (3 chặng *Hải Trình Ngắn* hoặc 5 chặng *Đại Hải Trình*) sinh màn tất định theo `seed`, lưu tiến độ dở dang trong `SaveStore.expeditionState` và thưởng lớn **Gợi ý** khi thắp sáng trọn vẹn ngọn hải đăng.
_Avoid_: Gauntlet mode, marathon run

**Android System Back Stack**:
Cầu nối điều hướng quay lại chuẩn Android 10–15 trong `MainActivity.java` qua `OnBackPressedCallback` gọi `window.__glassIsleHandleBack()`: đóng modal/nhánh giao diện theo ngăn xếp màn hình từ trong ra ngoài, và áp dụng bảo vệ nhấn Back 2 lần (*double-back exit guard*) ở màn Home trước khi gọi `finish()`.
_Avoid_: Hardware back hack, window.history exit
