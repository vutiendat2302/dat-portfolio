# Hướng dẫn xuất bản album và bài viết

Viết nội dung gốc bằng tiếng Việt. Album lấy dữ liệu từ `data/source/photos.json`, còn bài viết nằm trong `content/posts/vi/`. Hãy thay nội dung minh họa trong mẫu bài viết bằng thông tin thực tế trước khi xuất bản.

## Tạo album ảnh

### 1. Chuẩn bị và đồng bộ ảnh

- Đặt ảnh vào `public/photos/me/<slug-album>/` cho mục ảnh của mình, hoặc `public/photos/everyone/<slug-album>/` cho mục còn lại. Ưu tiên tên tệp ngắn, chữ thường và có dấu gạch nối. Giữ đúng đuôi và chữ hoa, chữ thường khi dùng đường dẫn trong JSON.
- Chọn ảnh bìa có chủ thể rõ khi cắt ngang. Kiểm tra quyền đăng ảnh và thông tin EXIF có thể nhạy cảm như tọa độ GPS, vì ảnh gốc được phục vụ trực tiếp.
- Chạy `npm run exif` từ thư mục gốc. Ví dụ, ba ảnh trong `public/photos/everyone/thang/` sẽ tạo album `thang` nếu thư mục chưa được gắn với album nào. Lệnh `npm run photos:sync` làm cùng việc.

### 2. Kiểm tra và biên tập album

Mở [`data/source/photos.json`](../data/source/photos.json) để xem album vừa đồng bộ. Album mới lấy tiêu đề và slug từ tên thư mục, chọn ảnh đầu tiên theo thứ tự tên tệp làm bìa và lấy ngày chụp, máy, ống kính từ EXIF khi có. Có thể sửa `title`, `description`, `story`, `location`, `credits`, đổi `coverImage` hoặc sắp lại mảng `photos`. Đường dẫn ảnh trong dữ liệu bắt đầu bằng `/photos/`.

Mẫu các trường biên tập ở cấp album được tạo sẵn theo cấu trúc sau:

```json
{
  "title": "",
  "description": "",
  "story": "",
  "date": "",
  "location": "",
  "coverImage": "",
  "credits": {
    "title": "",
    "photographer": { "name": "", "role": "", "note": "" },
    "model": { "name": "", "role": "", "note": "" }
  }
}
```

- Khi thêm ảnh vào một thư mục đã dùng, script ưu tiên album cùng nhóm đã chứa ảnh từ thư mục đó. Chẳng hạn, `everyone/hazy/` tiếp tục thuộc album `ha-noi-mua-dong`. Với thư mục chưa có ảnh trong dữ liệu, ID hoặc slug trùng tên thư mục cũng có thể gắn thư mục với một album có sẵn.
- Ảnh đã khai báo được nhận diện bằng `src` và giữ album hiện tại. Nếu lịch sử dữ liệu khiến nhiều album cùng nhận ảnh từ một thư mục, script sẽ liệt kê các album và dừng. Hãy đối chiếu `photos` của các album đó trước khi chạy lại.
- Ảnh đặt trực tiếp dưới `me/` hoặc `everyone/` vào album mặc định của nhóm. Dùng thư mục con riêng khi muốn tạo album riêng.

### 3. Thêm video YouTube

Đặt file MP4, MOV, WebM hoặc video thuộc định dạng hỗ trợ trong thư mục album rồi chạy `npm run exif`. Script tạo mục trong `photos` và dùng `videoFile` để nhận diện khi chạy lại. Git bỏ qua file video local theo `.gitignore`. Có thể thêm mục bằng tay nếu đã có link YouTube, khi đó bỏ trường `videoFile`.

```json
{
  "id": "ten-album-video",
  "videoFile": "/photos/everyone/ten-album/video.mp4",
  "youtubeUrl": "",
  "title": "Hậu trường buổi chụp",
  "date": "",
  "location": "",
  "story": "",
  "tags": []
}
```

Dán link YouTube vào `youtubeUrl`. Hỗ trợ video thường, Shorts, link rút gọn và video Unlisted có bật quyền nhúng. Lưới dùng thumbnail YouTube. Nếu muốn dùng thumbnail riêng, thêm `src` trỏ tới một ảnh local. Video mở trong lightbox và được đếm riêng với ảnh. Mục còn trống `youtubeUrl` chưa xuất hiện trên web. Để giữ toàn bộ album ở dạng nháp, đặt `"published": false` ở cấp album rồi đổi thành `true` khi sẵn sàng xuất bản.

### 4. Dịch và tạo ảnh hiển thị

Sau khi sửa dữ liệu nguồn, chạy theo thứ tự sau. Lệnh dịch dùng khóa Gemini như mô tả ở mục dịch tự động trong [README](../README.md).

```bash
npm run translate
npm run photos:variants
npm run photos:variants -- --check
```

Kiểm tra `data/translations/photos.json` đã có album mới và số ảnh, số video khớp với các mục đã sẵn sàng xuất bản. Mở `/vi/photos`, chọn đúng nhóm rồi vào `/vi/photos/<slug-album>`. Kiểm tra ảnh bìa, lưới trên mobile, bộ đếm, thứ tự các mục và thao tác chuyển giữa ảnh và video.

Đưa ảnh gốc, JSON nguồn và bản dịch, `data/photoVariants.json` và các file WebP mới trong `public/photo-variants/` vào cùng commit. Nếu build báo WebP thiếu hoặc cũ sau khi cập nhật ảnh, tạo lại bằng `npm run photos:variants`.

## Viết và xuất bản bài kỹ thuật

### 1. Tạo bản nháp

Tạo `content/posts/vi/<slug-bai-viet>.md` bằng Markdown chuẩn. Tên file tạo thành URL `/vi/blog/<slug-bai-viet>`. Giữ slug ổn định sau khi đã chia sẻ bài. Nếu cần ảnh bìa, đặt file trong `public/images/posts/` và dùng đường dẫn bắt đầu bằng `/images/posts/`.

```md
---
title: "Tối ưu ảnh gallery trong Next.js"
description: "Cách chọn kích thước thumbnail và đo lượng dữ liệu ảnh trên mobile."
date: "2026-12-06"
locale: "vi"
tags:
  - nextjs
  - web-performance
published: false
category: "Web Development"
translationKey: "toi-uu-anh-gallery-nextjs"
---

Mở đầu bằng vấn đề cụ thể và kết quả người đọc có thể tự kiểm tra.

## Bối cảnh và mục tiêu

## Cách thực hiện

## Cách kiểm tra kết quả

## Giới hạn và bài học
```

`title`, `description`, `date`, `locale`, `tags` và `published` là các trường cần điền theo quy ước repo. Viết ngày dạng chuỗi `"YYYY-MM-DD"`, để `published` là boolean và đặt `locale` trùng tên thư mục. Dùng cùng `translationKey` cho các bản dịch của một bài. Có thể thêm `coverImage`, `updatedAt` hoặc `featured`.

### 2. Biên tập bài

- **Mở bài.** Nêu vấn đề, đối tượng đọc và kết quả. Ví dụ, nói rõ bài dành cho người đang có gallery dùng ảnh gốc và muốn giảm lượng dữ liệu tải trên mobile.
- **Các bước thực hiện.** Dùng tiêu đề cấp hai và ba. Ghi phiên bản, điều kiện cần có và thư mục chạy lệnh khi chúng ảnh hưởng tới kết quả. Gắn ngôn ngữ cho khối code và mô tả dấu hiệu cho biết mỗi bước đã chạy đúng.
- **Kết quả và giới hạn.** Chạy thử các lệnh và đoạn code. Với số đo hiệu năng, ghi thiết bị hoặc viewport, điều kiện mạng, trạng thái cache và phạm vi đo. Dẫn tài liệu gốc cho các nhận định kỹ thuật cần đối chiếu.
- **Ảnh và bảng.** Dùng alt mô tả nội dung có ích cho người đọc. Xem lại bảng, đoạn code dài và ảnh trên mobile trước khi xuất bản.

### 3. Duyệt bản dịch và xuất bản

1. Giữ `published: false` khi còn biên tập. Bài nháp không xuất hiện trong danh sách bài viết.
2. Chuyển bài tiếng Việt sang `published: true` khi đã duyệt. Nếu xuất bản đa ngôn ngữ, chạy `npm run translate` và kiểm tra các file thực tế trong `content/posts/en/` và `content/posts/zh-TW/`. Rà lại thuật ngữ, lệnh, liên kết, ngày, alt ảnh, `locale` và `published` ở từng bản. Cập nhật và kiểm tra bản dịch khi sửa nguồn.
3. Chạy quy trình kiểm tra dưới đây. Mở trang blog, đường dẫn chi tiết và từng bản dịch dự định đăng. Kiểm tra tiêu đề, mô tả, ảnh, liên kết và khối code trước khi commit.

## Kiểm tra trước khi commit

```bash
npm run typecheck
npm run lint
npm run build
```

Xem `git status --short` và `git diff` để đối chiếu nội dung nguồn, bản dịch và các file tài nguyên thuộc lần xuất bản này.
