# Plan: game bắn phi thuyền không gian (H5, chơi trên máy tính)

Trạng thái: bản 2, ngày 25/12/2026. Đã duyệt, đang làm.

## 1. Đã chốt

| Mục        | Quyết định                                                                       |
| ---------- | -------------------------------------------------------------------------------- |
| Kiểu bay   | Arcade tự do 360°: chuột hướng mũi tàu, tàu tự ổn định, có né và tăng tốc        |
| Cấu trúc   | Bản đồ sao, chọn hệ sao rồi chọn ải                                              |
| Phạm vi    | **Game đầy đủ: 10 hệ sao là 10 chapter**, mỗi chapter 4 ải và 1 trùm, tổng 50 ải |
| Hư hại     | Mức vừa phải: ảnh hưởng lái và bắn, nhưng luôn bay được về trạm sửa              |
| Chất lượng | Bản đầu tiên giao cho bạn chơi đã là bản hoàn thiện, không giao bản nháp         |

Các điểm mình tự chọn, bạn chỉ cần nói nếu muốn khác:

- **Engine**: Babylon.js 9 + TypeScript + Vite, theo template H5 của team (giống `scrap_run`).
- **Phong cách**: sci-fi hiện đại tả thực, kim loại PBR. Không cartoon, không low-poly.
- **Ngôn ngữ**: giao diện mặc định tiếng Anh, đổi sang tiếng Việt được trong cài đặt. Nhân vật có tên tiếng Anh. Hội thoại bằng chữ, không lồng tiếng.
- **Âm thanh**: tự tổng hợp hiệu ứng và nhạc bằng code để không vướng bản quyền. Có gói âm thanh sẵn thì thay vào được.
- **Độ khó**: Dễ, Thường, Khó. Hỗ trợ tay cầm.
- **Model**: mình tự dựng trong Blender. ARIA chỉ dùng cho giao diện.

## 2. Trải nghiệm cốt lõi

Bay vào một vùng không gian, săn tàu ngoài hành tinh, tránh đòn lớn nhờ cảnh báo đỏ, đọc hư hại
trên chính con tàu của mình, quyết định đánh tiếp hay rút về trạm, rồi dùng phế liệu nhặt được
để nâng cấp.

Một ải dài 5 đến 8 phút, cả chiến dịch khoảng 4 đến 7 giờ chơi:

1. Nhận nhiệm vụ trên bản đồ sao, nhảy warp tới nơi.
2. Bay, giao tranh, làm mục tiêu của ải và mục tiêu phụ.
3. Tiếp nhiên liệu và sửa tàu ở trạm khi cần.
4. Nhận phế liệu và lõi ngoài hành tinh, nâng cấp trong xưởng, chọn ải tiếp.

Cốt truyện gọn: mỗi hệ sao giữ một mảnh khoá, đủ 9 mảnh thì mở được đường tới Null Crown.

Game tham khảo: Everspace 2 (cảm giác bay, nhặt đồ), Star Fox (nhịp ải, trùm có điểm yếu),
Ace Combat (camera, khoá mục tiêu), Chorus (né và drift).

## 3. Điều khiển và camera

| Phím              | Tay cầm (tên nút Xbox)    | Hành động                                      |
| ----------------- | ------------------------- | ---------------------------------------------- |
| Chuột             | Cần phải                  | Hướng mũi tàu theo tâm ngắm                    |
| Chuột trái / phải | RT / LT                   | Súng chính / vũ khí phụ (giữ để khoá mục tiêu) |
| W / S             | Cần trái lên / xuống      | Tăng / giảm ga                                 |
| A / D             | Cần trái sang ngang       | Lướt ngang trái / phải                         |
| Q / E             | Phím chữ thập trái / phải | Lăn tàu                                        |
| Shift             | RB                        | Tăng tốc, tốn nhiên liệu                       |
| Space             | A                         | Né (lăn nhanh kèm đẩy ngang), có thời gian hồi |
| R / F             | X / Y                     | Kỹ năng 1 / 2                                  |
| T                 | LB                        | Đổi mục tiêu, phát xung radar                  |
| X                 | Phím chữ thập lên         | Dùng bộ sửa khẩn cấp                           |
| C                 | Bấm cần phải              | Nhìn phía sau                                  |
| G                 | B                         | Cập trạm, tương tác                            |
| P, Esc            | Start                     | Tạm dừng                                       |
| H                 | View                      | Ẩn / hiện danh sách phím ở cạnh phải           |

- Phím và nút chuột đổi được trong cài đặt. Gợi ý trên màn hình đổi theo thiết bị dùng gần nhất.
- Camera phía sau tàu, bám trễ theo lò xo: tàu lệch khỏi tâm khi bẻ lái, nên thấy rõ thân tàu.
- Tăng tốc thì camera lùi ra, góc nhìn (FOV) mở rộng, có vệt tốc độ.
- Hỗ trợ ngắm nhẹ và chấm dự đoán điểm bắn đón.
- Camera không xuyên qua hành tinh, trạm và thiên thạch.
- Cài đặt chỉnh được độ nhạy, độ nhanh nhẹn của tàu, khoảng cách camera, mức hỗ trợ ngắm và độ rung.

## 4. Tình trạng tàu theo bộ phận

Không có thanh máu và không có con số. Người chơi đọc hư hại ở hai nơi:

- **Trên tàu thật**: vết xước, cháy sém, tia lửa điện, khói, lửa động cơ chập chờn, cánh gãy rời.
- **Hologram nhỏ ở góc màn hình**: mô hình tàu xoay theo tư thế thật, từng phần đổi từ xanh sang vàng, cam, rồi tối hẳn khi hỏng.

Mỗi bộ phận có 4 mức: nguyên vẹn, xước, hư nặng, hỏng.

| Bộ phận             | Khi hư nặng                   | Khi hỏng                           |
| ------------------- | ----------------------------- | ---------------------------------- |
| Cánh trái / phải    | Bẻ lái về phía đó chậm hơn    | Mất súng bên đó, một mảng cánh gãy |
| Động cơ trái / phải | Giảm tốc độ tối đa, phụt khói | Tàu lệch nhẹ, không tăng tốc được  |
| Kính chắn gió       | Kính nứt, HUD nhiễu           | Mất chấm bắn đón và radar          |
| Vũ khí              | Nhanh quá nhiệt               | Vũ khí phụ ngừng hoạt động         |
| Thân và lõi         | Đèn báo động, rò năng lượng   | **Tàu nổ, thua ải**                |

- Đòn trúng đâu thì hỏng đó. Bộ phận đã hỏng mà trúng tiếp thì sát thương truyền vào thân.
- Va chạm tính theo tốc độ và góc: quẹt nhẹ thì xước và toé lửa, đâm thẳng hành tinh hay tàu địch thì hỏng nặng.
- Khiên năng lượng tự hồi, hiện thành vầng sáng quanh hologram, che được vài phát nhẹ.
- Hỏng cả hai động cơ vẫn bay chậm được, để không bị kẹt.
- Bộ sửa khẩn cấp (số lượng có hạn) đưa một bộ phận lên một mức. Sửa hẳn phải về trạm.

## 5. Trạm

- **Trạm nhiên liệu**: dải neon xanh lam, cánh tay bơm tự nối vào tàu.
- **Trạm sửa chữa**: dải neon hổ phách, drone hàn bay quanh tàu, bộ phận liền lại từng phần trên hologram.
- **Xưởng**: nâng cấp tàu và vũ khí, có ở trạm lớn và trên bản đồ sao.

Trạm có đèn dẫn đường và hành lang cập bến. Vào vùng cập bến thì tàu tự lái nốt đoạn cuối.
Một số ải cho địch tấn công trạm, mất trạm là mất chỗ sửa.

Nhiên liệu dùng cho tăng tốc và warp. Hết nhiên liệu vẫn bay được ở tốc độ thường.

## 6. Mười chapter

Mỗi chapter thêm một luật chơi mới, một loại địch mới và phần thưởng mở khoá mới, để càng về sau
càng khác chứ không chỉ trâu máu hơn.

| #   | Hệ sao         | Không khí                            | Luật chơi mới                               | Địch mới                        | Mở khoá                            |
| --- | -------------- | ------------------------------------ | ------------------------------------------- | ------------------------------- | ---------------------------------- |
| 1   | Helios Reach   | Sao vàng, hành tinh xanh có vành đai | Bay, bắn, cập trạm, vành đai đá             | Drone bầy, Interceptor, Frigate | Gatling Rail, khiên bùng nổ        |
| 2   | Cryo Veil      | Sao lam, băng, tinh vân dày          | Tầm nhìn thấp, dò bằng radar                | Phantom                         | Rocket chùm, mồi nhử               |
| 3   | Ember Forge    | Sao đỏ, hành tinh dung nham          | Bão mặt trời theo đợt, phải nấp sau vật lớn | Bomber                          | Plasma Scatter, đạn nhiệt          |
| 4   | Verdant Maw    | Tinh vân sinh học, tàu sống          | Bào tử ăn mòn, bay trong lòng sinh vật      | Minelayer                       | Thân tàu Gunship, mìn hút          |
| 5   | Prism Expanse  | Sao lùn trắng, vành đai tinh thể     | Tia laser dội qua tinh thể                  | Lancer                          | Beam Laser, đạn xuyên giáp         |
| 6   | Iron Graveyard | Sao neutron, xác hạm đội cổ          | Bay xuyên xác tàu chật hẹp                  | Leech (bám vào hút nhiên liệu)  | Ngư lôi nặng, drone hộ tống        |
| 7   | Tempest Crown  | Rìa khí khổng lồ, bão sét            | Sét đánh có báo trước, gió đẩy lệch         | Stormcaller (nối tia điện)      | Thân tàu Vanguard, đạn điện chuyền |
| 8   | Binary Rift    | Hai sao quay quanh nhau, khe nứt     | Cổng dịch chuyển, trọng lực đổi hướng       | Blinker (dịch chuyển tức thời)  | Rift Lance, đạn ion                |
| 9   | Citadel Line   | Vành đai pháo đài quanh sao          | Hoả lực phòng thủ dày, bay trong rãnh hẹp   | Cruiser, tháp pháo              | Overdrive, cấp nâng thứ 5          |
| 10  | Null Crown     | Hố đen và đĩa bồi tụ                 | Trọng lực kéo, thời gian chậm gần tâm       | Ace (cùng kỹ năng với bạn)      | Chế độ vô tận, chơi lại nâng cao   |

### Các ải thường

| #   | Ải 1                        | Ải 2                         | Ải 3                    | Ải 4                          |
| --- | --------------------------- | ---------------------------- | ----------------------- | ----------------------------- |
| 1   | Tuần tra và cập trạm        | Rượt đuổi trong vành đai     | Bảo vệ trạm nhiên liệu  | Đột kích Frigate              |
| 2   | Dò tín hiệu trong tinh vân  | Cứu tàu kẹt trong băng       | Săn Phantom             | Phá máy gây nhiễu             |
| 3   | Hộ tống tàu hàng qua bão    | Chặn đoàn Bomber             | Phá lò luyện            | Chạy trước sóng lửa mặt trời  |
| 4   | Dọn ổ mìn bào tử            | Lấy mẫu mô sống              | Giữ trạm sửa bị nhiễm   | Đường hầm trong thân sinh vật |
| 5   | Mê cung tinh thể            | Đấu tầm xa với Lancer        | Xoay gương mở đường tia | Phục kích đoàn tàu            |
| 6   | Bay xuyên xác tàu mẹ        | Trục vớt hộp đen             | Thoát bầy Leech         | Khởi động trạm bỏ hoang       |
| 7   | Đua giữa bão sét            | Bảo vệ giàn thu khí          | Săn Stormcaller         | Phá tháp dẫn sét              |
| 8   | Chuỗi cổng dịch chuyển      | Giao tranh khi trọng lực đảo | Đóng khe nứt            | Đuổi Blinker qua cổng         |
| 9   | Mở đường qua vòng phòng thủ | Phá dàn radar                | Hộ tống tàu đổ bộ       | Hạ Cruiser                    |
| 10  | Vượt đĩa bồi tụ             | Đấu đội Ace                  | Cứu hạm đội đồng minh   | Phá ba neo trọng lực          |

## 7. Trùm

Mỗi trùm có 3 giai đoạn, bộ phận phá được, và bộ kỹ năng không trùng nhau.

| #   | Trùm                               | Kỹ năng                                                                                    | Cách hạ                                                        |
| --- | ---------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| 1   | **Broodmother**, tàu mẹ            | Thả bầy drone; quét laser ngang; mưa tên lửa đánh dấu vùng; xung EMP                       | Phá 4 khoang ấp, bay vào trong bắn lõi khi cửa mở              |
| 2   | **Leviathan**, rắn máy             | Lao xuyên bãi băng; cuộn vòng siết; quật đuôi hất băng; phun hơi lạnh khoá súng            | Bắn các đốt sáng, dụ nó đâm vào khối băng lớn                  |
| 3   | **Forge Titan**, xưởng chiến tranh | Búa từ trường hút tàu lại gần; tường kim loại nóng chảy; ném lõi nổ; nung giáp để tự vá    | Dụ ra vùng bão mặt trời cho giáp mềm, bắn đúng tấm đang nung   |
| 4   | **Mycelion**, sinh vật khổng lồ    | Xúc tu quất; mây bào tử ăn mòn kính; nuốt chửng; mọc lại phần đã mất                       | Đốt các nang trước khi mọc lại, chui vào miệng bắn tim         |
| 5   | **Prism Warden**, khối tinh thể    | Tia dội qua gương; tách bản sao; lồng tia xoay; mưa mảnh vỡ                                | Tìm bản thật nhờ bóng đổ, bắn vỡ gương để tia dội lại nó       |
| 6   | **Revenant**, Ace bất tử           | Né, EMP và mồi nhử như bạn; lao cắt; dựng xác tàu sống dậy; nhặt xác tự sửa                | Đấu tay đôi, phá từng bộ phận, bắn xác trước khi nó nhặt       |
| 7   | **Tempest Twins**, cặp song sinh   | Tia sét nối hai tàu quét ngang; kẹp hai phía; nạp điện vào mây; đổi khiên cho nhau         | Đánh cân cả hai, hạ hai tàu cách nhau dưới 10 giây             |
| 8   | **Riftweaver**, kẻ dệt cổng        | Bắn qua cổng từ sau lưng bạn; hoán đổi vị trí; lưới cổng; ném thiên thạch qua cổng         | Bắn vào cổng để đạn ra đúng điểm yếu sau lưng nó               |
| 9   | **Bastion**, pháo đài              | Rừng tháp pháo; tường laser trong rãnh; đại pháo nạp chậm; phóng tiêm kích                 | Bay trong rãnh phá ba lò, thoát ra trước khi nổ                |
| 10  | **Eclipse**, thiết giáp hạm        | Giếng hấp dẫn; pháo chính xuyên màn; khiên theo múi; mượn đòn đặc trưng của các trùm trước | Phá máy tạo khiên từng múi, dùng giếng hấp dẫn để lấy đà thoát |

### Quy tắc chỉ báo đỏ

- Mọi đòn đủ mạnh để làm một bộ phận tụt từ một mức trở lên đều phải báo trước.
- Thời gian báo tối thiểu 0,8 giây; đòn của trùm từ 1,2 đến 2 giây.
- Hình báo khớp đúng vùng trúng đòn: đường thẳng cho laser, khối cầu cho vụ nổ, hành lang cho cú húc, hình nón cho đạn chùm.
- Đòn từ ngoài màn hình có mũi tên đỏ ở rìa và âm thanh cảnh báo có hướng.
- Màu đỏ này chỉ dành cho nguy hiểm. Đạn thường của địch màu tím hồng, đạn của mình màu xanh lam hoặc vàng.
- Tối đa hai chỉ báo chồng nhau cùng lúc.

## 8. Nâng cấp

Hai loại tài nguyên: phế liệu (nhặt từ xác tàu, thiên thạch) và lõi ngoài hành tinh (từ trùm và tinh nhuệ).

- **Thân tàu**: Interceptor (nhanh, có từ đầu), Gunship (nhiều súng), Vanguard (giáp dày).
- **Nâng theo bộ phận**: động cơ, cánh, thân, buồng lái, lò phản ứng. Mỗi phần 5 cấp, đổi cả hình dáng tàu.
- **Súng chính**: Pulse Cannon (đầu), Gatling Rail, Plasma Scatter, Beam Laser, Rift Lance.
- **Vũ khí phụ**: tên lửa đuổi (đầu), rocket chùm, mìn hút, ngư lôi nặng.
- **Loại đạn**: nhiệt (cháy lan), xuyên giáp, điện chuyền, ion (tê liệt hệ thống).
- **Kỹ năng**: EMP (đầu), khiên bùng nổ, mồi nhử, drone hộ tống, Overdrive.
- **Ngoại hình**: màu sơn và màu đèn neon của tàu.

## 9. Sinh tự động

- Một seed sinh ra toàn bộ hệ sao: loại sao, 3 đến 6 hành tinh, mặt trăng, vành đai, bãi thiên thạch, màu tinh vân, vị trí trạm. Cùng seed luôn ra cùng kết quả.
- Loại hành tinh: đá, dung nham, băng, đại dương, sa mạc, khí khổng lồ, độc, tinh thể.
- Bề mặt tạo bằng shader nhiễu, nướng sẵn thành texture lúc vào ải. Có khí quyển, mây, ánh đèn thành phố ở mặt tối.
- Thiên thạch, khối băng, tinh thể: mỗi loại khoảng 12 khối gốc nhân bản hàng nghìn lần bằng instancing. Viên gần người chơi bắn vỡ được.
- Chiến dịch dùng seed cố định và đặt sự kiện bằng tay để kiểm soát nhịp chơi. Chế độ vô tận dùng seed ngẫu nhiên.
- Tỷ lệ nén cho game: tàu khoảng 14 m, hành tinh bán kính 1 đến 4 km. Không hạ cánh xuống hành tinh.

## 10. Hình ảnh và hiệu ứng

### Chất liệu và ánh sáng

- Vật liệu PBR: kim loại xước cạnh, tấm sơn phủ bóng, đường ghép tấm, đinh tán, vệt cháy quanh ống xả.
- Tinh vân của từng hệ sao được dùng làm môi trường phản chiếu, nên vỏ tàu ăn màu đúng nơi đang bay.
- Đèn tàu: đèn hiệu nhấp nháy, dải sáng dọc thân, đèn pha, lửa động cơ đổi theo ga.
- Hậu kỳ: HDR, bloom, tone mapping, tia sáng mặt trời, lens flare, motion blur nhẹ, SSAO ở mức cao.

### Trúng đạn và cháy nổ

Trúng đạn: chớp sáng, chùm tia lửa kéo dài theo hướng văng và nguội dần từ trắng sang cam, đèn động
hắt lên vỏ tàu, vết cháy bám lại, khựng hình 30 đến 50 ms ở đòn nặng, rung camera theo hướng đòn.
Mỗi loại đạn và mỗi chất liệu (kim loại, băng, đá, mô sống, tinh thể) có hiệu ứng trúng riêng.

Nổ tàu gồm các lớp chạy lệch nhau:

1. Chớp trắng và đèn động.
2. Sóng xung kích làm méo hình nền.
3. Quả cầu lửa cuộn, lấy từ mô phỏng lửa trong Blender rồi xuất thành flipbook.
4. Tia lửa và mảnh vỡ thật của con tàu, có khói bám theo.
5. Khói tàn còn đỏ ở lõi.

Tàu lớn nổ dây chuyền dọc thân rồi mới nổ chính. Hạ trùm có quay chậm ngắn.

Rung camera cộng dồn có trần, giảm nhanh. Cài đặt có giảm chớp sáng và đổi màu cảnh báo cho người mù màu.

## 11. Giao diện

- ARIA gen khung panel, icon, logo, ảnh bìa, tranh mở đầu từng chapter, chân dung nhân vật liên lạc.
- Phần chuyển động (tâm ngắm, vòng khoá mục tiêu, hologram, cảnh báo) làm bằng code và shader.
- HUD ít chữ, bám theo tàu: ga và nhiên liệu là vạch cong quanh tâm ngắm, radar nhỏ, hologram ở góc.
- Màn hình: menu chính, bản đồ sao, xưởng, HUD, tạm dừng, kết quả, cài đặt.
- Danh sách phím ở cạnh phải khi bay: mỗi dòng một chữ và phím của nó, sáng lên khi dùng. Dòng cập trạm và bộ sửa chỉ hiện khi dùng được.
- Bản đồ sao: vùng chưa mở cho thấy ảnh vùng đó bị làm tối, bóng đen của trùm và phần thưởng; tên trùm là "???" cho tới khi mở được ải trùm. Vùng đã qua trưng bày trùm bị hạ, sao và kỷ lục thời gian.
- Mỗi ải có một ảnh riêng, dùng ở bản đồ sao, lời giao nhiệm vụ, màn hình chờ, kết quả và lúc thua.
- Lưu game trong trình duyệt, có xuất và nhập mã lưu để chuyển máy.

Chi phí ARIA, theo báo giá ngày 25/12/2026 (tài khoản còn 2.594 credit):

| Hạng mục                    | Số ảnh | Credit mỗi ảnh | Tổng            |
| --------------------------- | ------ | -------------- | --------------- |
| Khung UI, icon, chân dung   | 31     | 4 đến 7        | 124 đến 217     |
| Tranh chapter và ảnh bìa 2K | 12     | 15             | 180             |
| **Cộng**                    | 43     |                | **304 đến 397** |

Tính cả làm lại, mình đề nghị trần **600 credit**. Chạm trần thì dừng và hỏi bạn.

## 12. Kỹ thuật

| Việc           | Chọn                                                             | Lý do                                                                         |
| -------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Engine         | Babylon.js 9.40, WebGL2                                          | Có sẵn PBR, hậu kỳ, hạt GPU, instancing, đèn cụm; đúng template của team      |
| Không gian lớn | Mỗi ải nằm trong bán kính 20 km quanh gốc toạ độ, ma trận 64 bit | Sai số dưới 2 mm nên không rung hình; shader tự viết không phải bù gốc toạ độ |
| Va chạm        | Tự viết: khối cầu, capsule, quét theo đường đạn                  | Không cần Havok; bớt vài MB và không để đạn xuyên qua vật                     |
| Mô phỏng       | Bước cố định 60 Hz, nội suy khi vẽ                               | Cảm giác bay giống nhau trên mọi máy                                          |
| Nội dung       | Địch, súng, ải, trùm khai báo bằng dữ liệu                       | 50 ải và 10 trùm dùng chung hệ thống, không viết riêng từng cái               |
| Test           | Vitest cho logic, bot tự chơi cho từng ải                        | 50 ải không thể kiểm bằng tay sau mỗi lần sửa                                 |
| Đóng gói       | Bản web tải theo chapter, và một file HTML mở là chạy            | Bản web nhẹ khi vào game; bản HTML theo quy trình report của team             |

### Cấu trúc code

```
src/core/       engine, vòng lặp, input, RNG theo seed, pool, lưu game
src/contracts/  kiểu dữ liệu và sự kiện dùng chung, khoá trước khi làm song song
src/gameplay/   bay, vũ khí, hư hại, AI địch, trùm, nhiệm vụ, nâng cấp
src/chapters/   dữ liệu từng chapter: hệ sao, ải, trùm, hội thoại
src/world/      sinh hệ sao, hành tinh, thiên thạch, tinh vân, trạm
src/vfx/        hạt, nổ, tia lửa, chỉ báo đỏ, rung camera, hậu kỳ
src/ui/         HUD, hologram, menu, bản đồ sao, xưởng
src/audio/      hiệu ứng, nhạc
art/            nguồn Blender và script dựng model
assets/         model, texture, icon dùng trong game
```

### Ngân sách hiệu năng

| Chỉ số                | Mục tiêu                                                                     |
| --------------------- | ---------------------------------------------------------------------------- |
| Khung hình            | 60 FPS ở 1080p trên laptop tầm trung (mức Vừa); tự giảm độ phân giải khi tụt |
| Draw call             | Dưới 250                                                                     |
| Tam giác trong cảnh   | Dưới 1,2 triệu                                                               |
| Hạt cùng lúc          | Dưới 20.000                                                                  |
| Model                 | Tàu chính khoảng 40.000 tam giác, địch 5.000 đến 15.000, trùm 80.000         |
| Tải lần đầu (bản web) | Dưới 25 MB, mỗi chapter thêm dưới 10 MB                                      |
| File HTML một file    | Dưới 120 MB                                                                  |

Để giữ dung lượng, các model dùng chung một bộ vật liệu kim loại và texture chi tiết; mỗi model
chỉ mang hình khối và mặt nạ riêng.

Template hiện viết cho mobile và cảm ứng. Khi khởi tạo mình sửa phần đó thành máy tính trước.

## 13. Làm sao để ưng ngay bản đầu

Vì bạn chỉ chơi khi game đã hoàn thiện, mình phải tự chặn lỗi trước. Mỗi thứ phải qua cửa của nó
rồi mới được làm tiếp:

| Cửa          | Cách kiểm                                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------- |
| Hình         | Mỗi model xem từ 4 góc và trong game, dưới ánh sáng của chapter. Nhìn như đồ chơi nhựa hoặc khối hộp thì làm lại |
| Hiệu ứng     | Quay từng khung hình lúc trúng đạn và nổ, xem đủ lớp, đúng nhịp, không che mất mục tiêu                          |
| Cảm giác bay | Đo độ trễ từ chuột tới tàu, thời gian quay 180°, độ trễ camera; so với mức đặt ra                                |
| Độ công bằng | Test tự động: đòn nặng nào không có chỉ báo đỏ, hoặc hình báo lệch vùng trúng, là lỗi                            |
| Chơi được    | Bot chơi trọn từng ải ở cả ba độ khó; không kẹt, không lỗi console                                               |
| Khác biệt    | Đặt 10 chapter và 10 trùm cạnh nhau; hai cái nào chơi giống nhau thì thiết kế lại                                |
| Hiệu năng    | Đo FPS, draw call và bộ nhớ ở cảnh nặng nhất của mỗi chapter                                                     |

Giới hạn cần nói trước: mình đo được số liệu bay nhưng không cầm chuột để cảm nhận như bạn. Vì
vậy độ nhạy, độ nhanh nhẹn, camera và độ rung đều chỉnh được ngay trong cài đặt, để lệch gu thì
kéo thanh trượt chứ không phải làm lại.

Bạn có thể mở bản đang làm bất cứ lúc nào để xem, nhưng mình không dừng lại chờ duyệt.

## 14. Các mốc

| Mốc                 | Nội dung                                                                             | Đạt khi                                                |
| ------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| M0 Nền              | Khởi tạo repo từ template, vòng lặp, input, `contracts`, trang test riêng từng mảng  | `npm run check` và `report` qua, HTML mở được từ ổ đĩa |
| M1 Bay và bắn       | Bay, camera, né, tăng tốc, súng, va chạm, thiên thạch                                | Qua cửa cảm giác bay                                   |
| M2 Chuẩn hình ảnh   | Tàu chính, một hành tinh, tinh vân, trạm, bộ nổ và tia lửa, hậu kỳ ở chất lượng cuối | Qua cửa hình và hiệu ứng; đây là chuẩn cho mọi thứ sau |
| M3 Hệ thống         | Hư hại, hologram, chỉ báo đỏ, AI địch, khung trùm, nhiệm vụ, xưởng, lưu game, HUD    | Chơi trọn một trận, đọc được hư hại không cần chữ      |
| M4 Chapter 1        | Đủ 4 ải, Broodmother, âm thanh, menu                                                 | Qua tất cả các cửa ở mục 13                            |
| M5 Chapter 2 đến 4  | Luật chơi, địch, trùm, model, tranh của từng chapter                                 | Như M4                                                 |
| M6 Chapter 5 đến 7  | Như trên                                                                             | Như M4                                                 |
| M7 Chapter 8 đến 10 | Như trên, thêm chế độ vô tận                                                         | Như M4                                                 |
| M8 Hoàn thiện       | Cân bằng cả chiến dịch, nhạc, tay cầm, tối ưu, hai bản đóng gói                      | **Giao bản chơi đầu tiên cho bạn**                     |

Chapter 1 phải đạt chất lượng cuối trước khi nhân ra, vì 9 chapter sau dùng lại toàn bộ hệ thống của nó.

## 15. Chia việc cho agent

M0 và M1 mình làm một mình, vì mọi mảng khác dựa vào khung này. Từ M2 chạy song song tối đa 4 agent
Opus, mỗi agent một worktree và một nhóm thư mục riêng:

| Mảng            | Thư mục được sửa                                         | Trang test                            |
| --------------- | -------------------------------------------------------- | ------------------------------------- |
| Model (Blender) | `art/`, `assets/models/`                                 | Xem model xoay, tách bộ phận          |
| Thế giới        | `src/world/`                                             | Đổi seed, xem hành tinh               |
| Hiệu ứng        | `src/vfx/`, `assets/textures/vfx/`                       | Bấm nút cho nổ, trúng đạn, chỉ báo đỏ |
| Giao diện       | `src/ui/`, `assets/ui/`                                  | HUD với dữ liệu giả                   |
| Mình            | `src/core/`, `src/contracts/`, `src/gameplay/`, ghép nối | Game thật                             |

Từ M5, mỗi agent nhận trọn một chapter trong `src/chapters/<số>/` cùng trùm của nó; mảng Model vẫn chạy riêng.

- Muốn đổi `contracts` thì phải qua mình, để các mảng không lệch nhau.
- Agent không tự commit. Mình chạy thử, xem hình, đọc diff rồi mới nhận; không đạt thì trả lại tối đa 3 vòng.
- Model tách sẵn từng bộ phận (`wing_l`, `wing_r`, `engine_l`, `engine_r`, `canopy`, `hull`...) để hệ thống hư hại dùng trực tiếp.

Khối lượng model: 3 thân tàu, 13 loại địch, 10 trùm, 3 loại trạm, khoảng 20 vật thể riêng của các chapter.

## 16. Rủi ro

| Rủi ro                                                              | Cách xử lý                                                                                                                                                              |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model dựng bằng script chưa đủ chất tả thực. Đây là rủi ro lớn nhất | Làm bộ chi tiết dùng lại (ống, tấm, khe tản nhiệt), nướng texture từ bản chi tiết cao, đạt tàu chính ở M2 rồi mới làm tàu khác. Nếu vẫn chưa đạt thì hỏi bạn về ARIA 3D |
| Lệch gu mà tới M8 mới biết                                          | Thanh chỉnh trong cài đặt; bản đang làm luôn mở được; mình gửi ảnh chụp ở cuối M2 và M4 để bạn nói sớm nếu lệch                                                         |
| 10 chapter bị lặp                                                   | Mỗi chapter có luật chơi riêng ở mục 6; cửa "Khác biệt" chặn trước khi nhận                                                                                             |
| Khói lửa trong suốt làm tụt FPS                                     | Hạt ở độ phân giải thấp hơn, giới hạn số lớp, mức đồ hoạ tự động                                                                                                        |
| Mất phương hướng trong không gian 360°                              | Bụi không gian, radar, mũi tên mục tiêu, tàu tự cân bằng nhẹ                                                                                                            |
| Hỏng bộ phận gây vòng xoáy thua                                     | Bộ sửa khẩn cấp, luôn bay về trạm được, chỉnh theo dữ liệu bot                                                                                                          |
| File HTML quá nặng                                                  | Dùng chung vật liệu, nén WebP, đo dung lượng ở mỗi mốc                                                                                                                  |
