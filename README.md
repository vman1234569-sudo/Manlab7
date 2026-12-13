# ManLab7

Thư viện học kỹ thuật cơ khí bằng tiếng Việt, gồm 9 môn, bài tập tương tác và các video tham khảo được chọn theo từng bài học.

[Mở trang học ManLab7](https://manlab7.honestessay7.chatgpt.site)

## Cấu trúc dự án

| Đường dẫn | Nội dung |
| --- | --- |
| `worker/main.js` | Đăng nhập, quản lý phiên, giới hạn truy cập và phục vụ học liệu |
| `worker/channel.js` | Đọc danh mục kênh BM Mechanical Design và mốc chương công khai |
| `library/content.bin` | 416 tệp giao diện và học liệu đã nén, mã hóa bằng AES-256-GCM |
| `library/key-name.txt` | Tên biến môi trường chứa khóa giải mã |
| `drizzle/` | Các bản cập nhật cấu trúc cơ sở dữ liệu D1 |
| `scripts/` | Đóng gói học liệu, build và kiểm thử ứng dụng |

## Build và kiểm thử

Dùng Node.js 24. Các script dùng thư viện tích hợp sẵn của Node.js.

```sh
npm run build
npm test
```

Lệnh build tạo Worker tại `dist/server/index.js`. Bộ kiểm thử tạo dữ liệu mẫu, tài khoản tạm và cơ sở dữ liệu SQLite trong bộ nhớ. Các bài kiểm thử không đăng nhập vào website thật. Phản hồi HTTP 403 trong bài kiểm thử nguồn video là một tình huống mô phỏng.

## Chạy trên máy chủ

Website cần môi trường hỗ trợ Cloudflare Workers, Web Crypto và cơ sở dữ liệu D1. GitHub Pages chỉ phục vụ tệp tĩnh nên không chạy được chức năng đăng nhập và giải mã bài học của dự án này.

1. Tạo một cơ sở dữ liệu D1 và gắn vào Worker với tên `DB`. Áp dụng các tệp SQL trong `drizzle/` theo thứ tự tên.
2. Cấu hình hai biến bí mật trong môi trường chạy. `MANLAB_LIBRARY_V5` là khóa riêng ứng với gói học liệu này. `MANLAB_VERIFIERS` chứa dữ liệu xác thực đã băm của ba tài khoản.
3. Triển khai Worker đã build. Khi dùng Sites, gắn đúng dự án đích trong cấu hình trước khi phát hành.

Bản GitHub giữ nguyên gói học liệu mã hóa và đọc danh sách tài khoản từ biến bí mật của máy chủ. Dữ liệu kiểm thử sử dụng tên giả. Biến `MANLAB_VERIFIERS` là một đối tượng JSON có đúng ba khóa, mỗi khóa là một tên đăng nhập viết thường. Giá trị tương ứng gồm `salt` riêng và `digest` dạng hex. Xem cách tạo dữ liệu mẫu trong `scripts/test.mjs`.

Khóa giải mã đang được quản lý riêng trên Sites. Thiếu khóa tương ứng, bản sao vẫn build và kiểm thử được nhưng không thể mở học liệu thực. Thao tác đẩy mã lên GitHub không tự động cập nhật website đang hoạt động.

## Cập nhật nội dung

Chỉnh sửa trong thư mục học liệu riêng của chủ sở hữu. Để tạo một gói mới, chạy `node scripts/seal.mjs <đường-dẫn-học-liệu>` trong một bản làm việc riêng. Script nhận một đối tượng JSON qua đầu vào chuẩn, gồm `key` là 32 byte ngẫu nhiên dạng hex và `keyName` là tên biến bí mật theo phiên bản. Lưu khóa ở nơi quản lý bí mật của máy chủ và cập nhật tên biến trong tài liệu khi thay gói.

Sau khi đóng gói, chạy lại `npm run build`. Chạy `node scripts/test.mjs <đường-dẫn-học-liệu>` với cùng đầu vào bảo mật để đối chiếu các tệp đã giải mã với bản gốc. Giữ khóa cũ nếu còn cần khôi phục phiên bản trước.

Không đưa mật khẩu, giá trị băm đăng nhập, khóa, dữ liệu phiên hoặc bản học liệu chưa mã hóa vào Git.
