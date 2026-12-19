# Kiểm định công trình theo từng bộ phận

Một mục trong `componentCoverage` có thể được viết tay. Để biết bộ phận nào thật sự đã được đối chiếu, cần xem ảnh, lượt gọi mô hình và nhận xét của người duyệt. Bước kiểm định dùng danh sách `partIds` trong `data/monuments.json`. Danh sách `items` chỉ mô tả các chi tiết gắn thêm.

## Trước khi dựng

1. Lưu ảnh vào `data/research/<slug>/photos`. Ghi tác giả, đường dẫn, giấy phép, tọa độ cắt và SHA-256 trong `photos.json`. Hai vùng cắt từ cùng một ảnh vẫn chỉ là một góc chụp. Ghi riêng số đo có nguồn, trị số ước lượng và phần chưa quan sát được.
2. Lập `inspection.json` theo từng mã bộ phận. Với mỗi phần, ghi nhóm cấu kiện, ít nhất hai ảnh tham chiếu, ít nhất hai góc render và những đặc điểm dễ làm sai. Đối với tượng và trang trí, phải có ảnh cận. Nếu thiếu, tìm ảnh bổ sung trước khi kết luận.
3. Đánh dấu đường bao mặt trước và mặt bên trong `traces.json`. Ghi cách hiệu chỉnh phối cảnh và giới hạn phép đo. Chạy `make monument/evidence MONUMENT=<slug>` để kiểm tra ảnh và nguồn. Cần xem cả cảnh báo thiếu góc.
4. Kiểm tra riêng các chi tiết lặp. Với Tháp Rùa, so từng góc mái với ảnh cận, kiểm tra đường cong của thân, điểm tựa, hướng đầu, hàm, mào và màu mảnh sành. Ghi rõ phần nào được suy đoán khi thiếu ảnh mặt sau.

## Dựng và kiểm tra

Chạy từ thư mục gốc. Các lệnh dưới đây dùng bộ dựng và camera của Tháp Rùa. Công trình mới cần bộ dựng và kế hoạch chụp tương ứng.

```sh
make monument/rebuild MONUMENT=thap-rua
npm run build
npm run start
```

Ở terminal khác, chụp trên GPU thật, kiểm tra từng ảnh và chạy hai lệnh đối chiếu qua Fireworks Nexus. Các lệnh này gửi ảnh render và ảnh tham chiếu cho dịch vụ. CI chỉ kiểm tra hồ sơ đã lưu.

```sh
node scripts/capture-thap-rua.mjs http://127.0.0.1:3000
make monument/component-scan MONUMENT=thap-rua
make monument/vlm-review MONUMENT=thap-rua
```

Lệnh đầu chụp toàn cảnh, các mặt, góc cao, bóng, mái và bốn góc rồng. Kiểm tra lại khung cắt nếu đổi camera. Nếu ảnh trống, cắt mất chi tiết, lặp góc hoặc hiện lỗi shader, chụp lại trước khi chấm.

Lệnh thứ hai gửi riêng ảnh của từng bộ phận và sáu tiêu chí. C1 kiểm tra ảnh có đủ rõ. C2 so hình dáng. C3 so bề mặt. C4 kiểm tra chữ và họa tiết. C5 kiểm tra tiếp xúc. C6 đối chiếu chi phí hình học. Kết quả ở `component-scan.json` gồm mã mô hình, số token, dấu kiểm ảnh, GLB, prompt và nhận xét. Khi lượt chạy đủ dữ liệu, kết quả được chép sang hồ sơ chi tiết, kể cả điểm trượt. Nếu còn tệp `.pending`, lượt chạy chưa hoàn tất.

Khi thiếu ảnh, quay lại nghiên cứu. Khi sai hình học, sửa CAD rồi dựng lại. Khi sai vật liệu, sửa texture hoặc shader và chụp lại. Với nhận xét có thể do góc máy, đối chiếu ảnh khác và mặt cắt CAD. Lưu lý do bất đồng. Không tự điền điểm thay thế. Chỉ so đường bao toàn tháp sẽ bỏ sót những phần nhỏ.

Lệnh cuối đối chiếu toàn cảnh rồi rà lại danh sách bộ phận. Thiếu nhận xét, lỗi đọc kết quả, lỗi nghiêm trọng hoặc thiếu ảnh đều chặn phát hành. Khi chạy tự động, lượt scan trượt sẽ dừng pipeline. Có thể chạy riêng lệnh toàn cảnh để chẩn đoán thêm.

## Quyết định phát hành

Sau khi xem ảnh, chạy `cd orchestrator && npx tsx src/verify-monument.ts digest thap-rua` để lấy dấu kiểm phiên bản. Chỉ ghi `review.json` khi thực sự chấp nhận từng phần. Hồ sơ cần người duyệt, GPU, dấu kiểm phiên bản, SHA-256 của các ảnh, mã ảnh thật, góc render, nhận xét cụ thể cho từng bộ phận và giới hạn của bản dựng. Xem schema trong `orchestrator/src/verify-monument.ts`.

Chạy `make monument/review MONUMENT=thap-rua` và `make monument/check-all` từ thư mục gốc trước khi merge. Hai công trình cũ chỉ được giữ nguyên khi tài sản khớp phiên bản đã ghi. Dấu kiểm phát hiện dữ liệu cũ hoặc thay đổi sau khi duyệt. Chúng không chứng minh ai đã tạo hồ sơ. Người duyệt vẫn phải kiểm tra ảnh và bằng chứng.
