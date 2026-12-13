/**
 * 16 Multi-Industry Practical Vietnamese Career Edu Courses (2 per industry x 8 industries)
 * Linked directly to the 120-question Multi-Industry Interview Bank.
 */
export const MULTI_INDUSTRY_COURSES = [
  // 1. SALES_RETAIL
  {
    slug: "sales-b2b-negotiation-objections",
    category: "SALES_RETAIL",
    skillName: "Đàm phán & Xử lý từ chối B2B",
    title: "Đàm phán B2B & Xử lý Từ chối Giá thực chiến",
    durationMinutes: 25,
    level: "INTERMEDIATE",
    summary:
      "Làm chủ khung khám phá nhu cầu SPIN/BANT, bảo vệ biên lợi nhuận khi khách chê giá cao và chốt hợp đồng B2B bền vững.",
    modules: [
      {
        id: "m1",
        title: "1. Khám phá nỗi đau trước khi báo giá (SPIN & BANT)",
        content:
          "Sai lầm lớn nhất của nhân viên kinh doanh là báo giá quá sớm trước khi lượng hóa chi phí cơ hội của khách hàng. Hãy xác định rõ Ngân sách (Budget), Người quyết định (Authority), Nỗi đau cấp bách (Need) và Thời hạn (Timeline) để cuộc đàm phán đặt trên giá trị ROI thay vì giảm giá thuần túy.",
      },
      {
        id: "m2",
        title: "2. Kỹ thuật 4 bước xử lý từ chối giá (LAER)",
        content:
          "Áp dụng Listen (Lắng nghe không ngắt lời) -> Acknowledge (Ghi nhận góc nhìn ngân sách) -> Explore (Hỏi lại khách đang so sánh trên tiêu chí nào: giá mua ban đầu hay tổng chi phí sở hữu TCO?) -> Respond (Đề xuất điều chỉnh phạm vi, lịch thanh toán hoặc gói dùng thử thay vì cắt thẳng giá).",
      },
      {
        id: "m3",
        title: "3. Bảo vệ biên lợi nhuận & nguyên tắc nhượng bộ có điều kiện",
        content:
          "Không bao giờ nhượng bộ một chiều. Mỗi ưu đãi về chiết khấu hoặc công nợ cần đi kèm điều kiện đổi lại như ký hợp đồng 12 tháng, cam kết sản lượng tối thiểu hoặc thanh toán sớm.",
      },
    ],
    quiz: [
      {
        question: "Khi khách hàng B2B nói 'Giá bên em cao hơn đối thủ 15%', phản ứng đầu tiên hiệu quả nhất là gì?",
        options: [
          "Lập tức xin sếp giảm 15% để không mất đơn hàng",
          "Lắng nghe, ghi nhận và hỏi làm rõ khách đang so sánh trên những hạng mục và tiêu chí nào",
          "Chê chất lượng đối thủ kém hơn để bảo vệ sản phẩm",
          "Gửi lại bảng giá cũ và kết thúc cuộc gọi",
        ],
        answerIndex: 1,
      },
      {
        question: "Nguyên tắc quan trọng nhất khi nhượng bộ chiết khấu trong đàm phán B2B là gì?",
        options: [
          "Giảm giá ngay trong buổi gặp đầu tiên để tạo thiện cảm",
          "Chỉ giảm giá khi đi kèm điều kiện đối ứng như tăng sản lượng hoặc ký dài hạn",
          "Không bao giờ cho phép bất kỳ hình thức ưu đãi nào",
          "Hứa miệng rồi tính sau khi ký hợp đồng",
        ],
        answerIndex: 1,
      },
      {
        question: "Mục tiêu cốt lõi của việc hỏi về 'Tác động kinh doanh' (Implication) trong mô hình SPIN là gì?",
        options: [
          "Kéo dài thời gian họp cho đủ 60 phút",
          "Giúp khách hàng tự thấy chi phí nếu không giải quyết vấn đề lớn hơn giá dịch vụ",
          "Thu thập thông tin cá nhân của người mua hàng",
          "Tránh phải gửi đề xuất bằng văn bản",
        ],
        answerIndex: 1,
      },
    ],
  },
  {
    slug: "sales-crm-pipeline-forecasting",
    category: "SALES_RETAIL",
    skillName: "Quản trị Phễu bán hàng & CRM",
    title: "Quản trị Phễu bán hàng, CRM & Dự báo Doanh số",
    durationMinutes: 20,
    level: "INTERMEDIATE",
    summary:
      "Xây dựng kỷ luật cập nhật CRM, tính tỷ lệ chuyển đổi theo từng chặng và dự báo doanh số sát thực tế theo tháng/quý.",
    modules: [
      {
        id: "m1",
        title: "1. Thiết kế các giai đoạn phễu rõ tiêu chí thoát (Exit Criteria)",
        content:
          "Một phễu bán hàng chuẩn cần định nghĩa rõ điều kiện chuyển giai đoạn (VD: từ Đã tiếp cận sang Đề xuất giải pháp chỉ khi khách xác nhận nhu cầu và người duyệt), tránh tình trạng phễu phình to nhưng toàn cơ hội ảo.",
      },
      {
        id: "m2",
        title: "2. Phân tích tốc độ bán hàng (Sales Velocity)",
        content:
          "Sales Velocity = (Số cơ hội × Giá trị trung bình × Tỷ lệ chốt) / Chu kỳ bán hàng. Khi hụt KPI, phân rã đúng 1 trong 4 biến số để đưa hành động khắc phục trúng đích thay vì chỉ gọi thêm khách ngẫu nhiên.",
      },
      {
        id: "m3",
        title: "3. Đọc chỉ báo sớm & dự báo doanh số chính xác",
        content:
          "Duy trì tỷ lệ phủ phễu (Pipeline Coverage) tối thiểu 3 lần chỉ tiêu doanh số nếu tỷ lệ chốt trung bình khoảng 30%, đồng thời rà soát định kỳ các deal đứng yên quá 14 ngày.",
      },
    ],
    quiz: [
      {
        question: "Nếu mục tiêu quý là 1 tỷ VND và tỷ lệ chốt trung bình đạt 25%, tổng giá trị cơ hội hợp lệ trong phễu nên ở mức tối thiểu bao nhiêu?",
        options: ["1 tỷ VND", "2 tỷ VND", "4 tỷ VND", "500 triệu VND"],
        answerIndex: 2,
      },
      {
        question: "Bốn biến số cấu thành tốc độ bán hàng (Sales Velocity) gồm những yếu tố nào?",
        options: [
          "Số lượng nhân viên, lương cứng, hoa hồng và số cuộc gọi",
          "Số cơ hội, giá trị đơn trung bình, tỷ lệ chốt và độ dài chu kỳ bán hàng",
          "Ngân sách marketing, lượng truy cập web, lượt thích và số bài đăng",
          "Chi phí văn phòng, tồn kho, chiết khấu và công nợ",
        ],
        answerIndex: 1,
      },
      {
        question: "Vì sao mỗi giai đoạn trên CRM phải có tiêu chí chuyển bước (Exit Criteria) rõ ràng?",
        options: [
          "Để báo cáo đẹp mắt hơn",
          "Để tránh giữ các cơ hội ảo làm sai lệch dự báo doanh số",
          "Để giảm số lượng khách hàng tiềm năng cần gọi",
          "Để thay thế hoàn toàn vai trò của quản lý",
        ],
        answerIndex: 1,
      },
    ],
  },

  // 2. FINANCE_BANKING
  {
    slug: "finance-vas-statement-analysis",
    category: "FINANCE_BANKING",
    skillName: "Phân tích Báo cáo Tài chính & VAS",
    title: "Phân tích Báo cáo Tài chính, Dòng tiền & Chuẩn mực VAS",
    durationMinutes: 30,
    level: "INTERMEDIATE",
    summary:
      "Đọc hiểu liên kết 3 báo cáo tài chính, kiểm soát công nợ - tồn kho, nhận diện rủi ro dòng tiền và tuân thủ chuẩn mực kế toán Việt Nam (VAS).",
    modules: [
      {
        id: "m1",
        title: "1. Liên kết 3 báo cáo: Kết quả kinh doanh, Cân đối kế toán & Lưu chuyển tiền tệ",
        content:
          "Lợi nhuận kế toán dương không đồng nghĩa với tiền mặt dồi dào. Cần đối chiếu Lợi nhuận sau thuế với Dòng tiền thuần từ hoạt động kinh doanh (OCF), kiểm tra vòng quay khoản phải thu (DSO) và hàng tồn kho (DIO).",
      },
      {
        id: "m2",
        title: "2. Các điểm hay sai khi hạch toán theo chuẩn mực VAS & thuế GTGT/TNDN",
        content:
          "Nắm chắc nguyên tắc phù hợp doanh thu – chi phí, điều kiện chi phí được trừ khi tính thuế TNDN (hóa đơn hợp pháp, chứng từ thanh toán không dùng tiền mặt, phục vụ sản xuất kinh doanh) và trích lập dự phòng phải thu khó đòi.",
      },
      {
        id: "m3",
        title: "3. Trình bày báo cáo tài chính ngắn gọn cho Ban Giám đốc",
        content:
          "Thay vì đọc lại bảng số dài, hãy nêu 3 điểm chính: Biên lợi nhuận biến động do đâu, Dòng tiền 90 ngày tới có thắt nút không, và Đề xuất 2 phương án hành động cụ thể.",
      },
    ],
    quiz: [
      {
        question: "Một doanh nghiệp có lợi nhuận sau thuế tăng 30% nhưng dòng tiền từ hoạt động kinh doanh âm liên tục 2 quý. Nguyên nhân phổ biến nhất cần kiểm tra ngay là gì?",
        options: [
          "Doanh nghiệp đóng thuế quá ít",
          "Khoản phải thu khách hàng hoặc hàng tồn kho tăng đột biến làm đọng vốn",
          "Công ty trả lương quá thấp",
          "Lãi suất tiền gửi giảm nhẹ",
        ],
        answerIndex: 1,
      },
      {
        question: "Điều kiện cốt lõi để một khoản chi phí được tính là chi phí được trừ khi quyết toán thuế TNDN tại Việt Nam là gì?",
        options: [
          "Chỉ cần có sự đồng ý miệng của trưởng phòng",
          "Thực tế phát sinh liên quan hoạt động SXKD, có đủ hóa đơn chứng từ hợp pháp và chứng từ thanh toán theo quy định",
          "Chỉ cần chi bằng tiền mặt dưới mọi giá trị",
          "Mọi khoản chi ghi trên sổ nội bộ đều được trừ",
        ],
        answerIndex: 1,
      },
      {
        question: "Chỉ số DSO (Số ngày thu tiền bình quân) tăng mạnh qua các quý cảnh báo điều gì?",
        options: [
          "Khách hàng thanh toán nhanh hơn dự kiến",
          "Rủi ro thu hồi công nợ chậm và áp lực thiếu hụt vốn lưu động",
          "Hàng tồn kho đang bán rất chạy",
          "Biên lợi nhuận gộp tăng cao",
        ],
        answerIndex: 1,
      },
    ],
  },
  {
    slug: "banking-sme-credit-risk",
    category: "FINANCE_BANKING",
    skillName: "Thẩm định Tín dụng & Rủi ro SME",
    title: "Thẩm định Tín dụng Doanh nghiệp SME & Quản trị Rủi ro",
    durationMinutes: 25,
    level: "INTERMEDIATE",
    summary:
      "Ứng dụng mô hình 5C, kiểm tra chéo nguồn thu thực tế, định giá tài sản bảo đảm và nhận diện sớm dấu hiệu nợ xấu SME.",
    modules: [
      {
        id: "m1",
        title: "1. Khung thẩm định 5C cho khách hàng SME",
        content:
          "Đánh giá đồng bộ Character (lịch sử tín dụng CIC, uy tín chủ doanh nghiệp), Capacity (khả năng trả nợ từ dòng tiền thực, hệ số DSCR ≥ 1.25), Capital (vốn tự có), Collateral (tính thanh khoản tài sản bảo đảm) và Conditions (chu kỳ ngành).",
      },
      {
        id: "m2",
        title: "2. Kiểm chứng số liệu thực địa khi BCTC thuế khác sổ nội bộ",
        content:
          "Với nhiều SME Việt Nam, cần đối chiếu chéo sao kê tài khoản ngân hàng 12 tháng, hóa đơn đầu vào/đầu ra, tờ khai thuế GTGT, hợp đồng đầu ra và khảo sát thực tế kho bãi/nhà xưởng.",
      },
      {
        id: "m3",
        title: "3. Cấu trúc điều kiện tín dụng & giám sát sau vay",
        content:
          "Gắn điều kiện giải ngân theo tiến độ chứng từ mục đích vay, yêu cầu cam kết luân chuyển dòng tiền qua tài khoản ngân hàng và cảnh báo sớm khi chậm trả lãi hoặc biến động đối tác lớn.",
      },
    ],
    quiz: [
      {
        question: "Trong thẩm định tín dụng SME, nguồn trả nợ chính (nguồn cấp 1) phải đến từ đâu?",
        options: [
          "Bán thanh lý tài sản bảo đảm ngay khi đến hạn",
          "Dòng tiền tạo ra từ hoạt động sản xuất kinh doanh cốt lõi của doanh nghiệp",
          "Vay nóng từ bên ngoài để đảo nợ",
          "Tiền góp vốn cá nhân không rõ nguồn gốc",
        ],
        answerIndex: 1,
      },
      {
        question: "Khi doanh nghiệp SME cung cấp báo cáo tài chính có doanh thu chênh lệch lớn so với sao kê ngân hàng, chuyên viên thẩm định nên làm gì?",
        options: [
          "Tự động bỏ qua sao kê và tin hoàn toàn báo cáo giấy",
          "Đối chiếu chéo tờ khai thuế, hóa đơn, hợp đồng lớn và khảo sát thực tế hoạt động kinh doanh",
          "Duyệt nhanh hạn mức tối đa để kịp chỉ tiêu tháng",
          "Yêu cầu khách hàng tự sửa lại con số sao kê",
        ],
        answerIndex: 1,
      },
      {
        question: "Hệ số DSCR (Debt Service Coverage Ratio) phản ánh điều gì?",
        options: [
          "Tỷ lệ lợi nhuận trên vốn chủ sở hữu",
          "Khả năng tạo dòng tiền hoạt động để chi trả gốc và lãi vay đến hạn",
          "Tốc độ tăng trưởng nhân sự hằng năm",
          "Tỷ trọng tài sản cố định trên tổng tài sản",
        ],
        answerIndex: 1,
      },
    ],
  },

  // 3. MARKETING_MEDIA
  {
    slug: "marketing-performance-roas-ga4",
    category: "MARKETING_MEDIA",
    skillName: "Performance Marketing & Tối ưu ROAS",
    title: "Performance Marketing, Phân tích Phễu GA4 & Tối ưu ROAS",
    durationMinutes: 25,
    level: "INTERMEDIATE",
    summary:
      "Đọc đúng chỉ số CPA, ROAS, CAC/LTV, chẩn đoán điểm nghẽn chiến dịch quảng cáo đa kênh và thiết kế thử nghiệm A/B có ý nghĩa thống kê.",
    modules: [
      {
        id: "m1",
        title: "1. Phân rã chỉ số: Khi CPA tăng vọt, lỗi nằm ở đâu?",
        content:
          "Tách phễu thành 3 tầng: CPM & CTR (vấn đề tệp đối tượng hoặc mẫu quảng cáo đã bão hòa), Tỷ lệ giữ chân trang đích (tốc độ tải, thông điệp lệch kỳ vọng), và Tỷ lệ chốt đơn/để lại thông tin (giá, ưu đãi, độ tin cậy).",
      },
      {
        id: "m2",
        title: "2. Đo lường ROAS thực tế so với Biên lợi nhuận gộp",
        content:
          "ROAS hòa vốn = 1 / Biên lợi nhuận gộp. Ví dụ biên gộp 40% thì ROAS phải vượt 2.5 mới có lãi trước chi phí cố định. Kết hợp theo dõi MER (tổng doanh thu / tổng chi phí quảng cáo) để không bị sai lệch phân bổ giữa Meta và Google.",
      },
      {
        id: "m3",
        title: "3. Quy chuẩn thử nghiệm A/B tránh đốt ngân sách",
        content:
          "Mỗi lần chỉ thay đổi 1 biến chính (hook 3 giây đầu, ưu đãi hoặc tiêu đề trang đích), giữ ngân sách và thời gian đủ mẫu trước khi kết luận thay vì tắt quảng cáo cảm tính sau 6 giờ.",
      },
    ],
    quiz: [
      {
        question: "Nếu sản phẩm có biên lợi nhuận gộp 25%, mức ROAS tối thiểu để hòa vốn trực tiếp trên chi phí hàng bán là bao nhiêu?",
        options: ["1.5", "2.5", "4.0", "0.25"],
        answerIndex: 2,
      },
      {
        question: "Chiến dịch quảng cáo có CTR rất cao (3.8%) nhưng tỷ lệ chuyển đổi trên trang đích rất thấp (0.3%). Vấn đề nhiều khả năng nằm ở đâu nhất?",
        options: [
          "Mẫu quảng cáo không ai muốn bấm vào",
          "Trang đích tải chậm, thông điệp lệch với quảng cáo hoặc quy trình đặt hàng phức tạp",
          "Ngân sách chạy chưa đủ lớn",
          "Chưa chạy thêm kênh báo chí",
        ],
        answerIndex: 1,
      },
      {
        question: "Nguyên tắc quan trọng khi chạy A/B test mẫu quảng cáo là gì?",
        options: [
          "Đổi đồng thời cả hình ảnh, tiêu đề, giá bán và tệp khách hàng cùng lúc",
          "Cô lập 1 biến thử nghiệm chính và chờ đủ dữ liệu trước khi kết luận",
          "Tắt nhóm yếu sau 2 tiếng chạy đầu tiên",
          "Chỉ đánh giá dựa trên lượt thích bài viết",
        ],
        answerIndex: 1,
      },
    ],
  },
  {
    slug: "marketing-brand-content-strategy",
    category: "MARKETING_MEDIA",
    skillName: "Chiến lược Thương hiệu & Nội dung",
    title: "Chiến lược Thương hiệu, Insight Khách hàng & Nội dung Đa kênh",
    durationMinutes: 20,
    level: "INTERMEDIATE",
    summary:
      "Chuyển hóa Insight thực tế thành thông điệp khác biệt, lập kế hoạch nội dung gắn phễu chuyển đổi và xử lý khủng hoảng truyền thông bài bản.",
    modules: [
      {
        id: "m1",
        title: "1. Phân biệt Sự thật hiển nhiên (Observation) và Insight đắt giá",
        content:
          "Observation là điều ai cũng thấy ('Mẹ bỉm sữa bận rộn'). Insight đào sâu mâu thuẫn tâm lý chưa được giải tỏa để định vị sản phẩm đúng điểm chạm cảm xúc và lý trí.",
      },
      {
        id: "m2",
        title: "2. Gắn trụ cột nội dung với từng chặng hành trình khách hàng",
        content:
          "Cân bằng nội dung Nhận biết (giáo dục thị trường, giải trí đúng tệp), Cân nhắc (so sánh, case study khách hàng thật) và Chuyển đổi (chứng thực xã hội, giải đáp băn khoăn mua hàng).",
      },
      {
        id: "m3",
        title: "3. Quy trình 4 bước ứng phó khủng hoảng truyền thông",
        content:
          "Khoanh vùng mức độ ảnh hưởng -> Xác minh sự thật nội bộ trước khi phát ngôn -> Phản hồi minh bạch, đồng cảm và nêu biện pháp khắc phục cụ thể -> Theo dõi dư luận và rút kinh nghiệm quy trình.",
      },
    ],
    quiz: [
      {
        question: "Khi thương hiệu gặp phản ánh tiêu cực lan truyền nhanh trên mạng xã hội về chất lượng dịch vụ, hành động chuẩn mực đầu tiên là gì?",
        options: [
          "Xóa bình luận và chặn tài khoản khách hàng ngay lập tức",
          "Xác minh nhanh sự việc nội bộ, phản hồi minh bạch với thái độ cầu thị và đưa phương án xử lý cụ thể",
          "Im lặng hoàn toàn chờ dư luận tự lắng xuống",
          "Đổ lỗi cho nhân viên mới ngay trên fanpage công khai",
        ],
        answerIndex: 1,
      },
      {
        question: "Một kế hoạch nội dung thương hiệu hiệu quả cần gắn kết với yếu tố nào nhất?",
        options: [
          "Chỉ tập trung đu mọi trào lưu đang thịnh hành bất kể liên quan hay không",
          "Hành trình khách hàng, định vị thương hiệu và mục tiêu kinh doanh đo được",
          "Đăng càng nhiều bài bán hàng trực tiếp mỗi ngày càng tốt",
          "Sao chép y nguyên lịch đăng bài của đối thủ",
        ],
        answerIndex: 1,
      },
      {
        question: "Đâu là đặc điểm của một Consumer Insight tốt?",
        options: [
          "Một câu mô tả nhân khẩu học chung chung",
          "Chạm đúng động cơ hoặc mâu thuẫn ẩn sâu giúp mở khóa hành vi mua hàng",
          "Khẩu hiệu quảng cáo ngắn gọn",
          "Thống kê dân số quốc gia",
        ],
        answerIndex: 1,
      },
    ],
  },

  // 4. HR_OPERATIONS
  {
    slug: "hr-cb-labor-law-vietnam",
    category: "HR_OPERATIONS",
    skillName: "Nghiệp vụ C&B & Luật Lao động VN",
    title: "Nghiệp vụ C&B, Luật Lao động Việt Nam & Quản trị BHXH",
    durationMinutes: 25,
    level: "INTERMEDIATE",
    summary:
      "Nắm vững quy định hợp đồng lao động, làm thêm giờ, thuế TNCN, BHXH và cách xử lý tình huống nhân sự nhạy cảm đúng pháp luật Việt Nam.",
    modules: [
      {
        id: "m1",
        title: "1. Quy định cốt lõi của Bộ luật Lao động 2019 cần nhớ khi phỏng vấn",
        content:
          "Phân biệt thời gian thử việc theo trình độ (tối đa 60 ngày cho trình độ cao đẳng trở lên, 180 ngày cho người quản lý doanh nghiệp), lương thử việc tối thiểu 85%, và giới hạn ký hợp đồng xác định thời hạn tối đa 2 lần liên tiếp.",
      },
      {
        id: "m2",
        title: "2. Tính lương tăng ca (OT), BHXH và thuế TNCN chính xác",
        content:
          "Mức lương làm thêm giờ tối thiểu: 150% ngày thường, 200% ngày nghỉ hằng tuần, 300% ngày lễ/Tết (chưa kể lương ngày lễ). Đối chiếu kỹ mức trần đóng BHXH/BHYT/BHTN và giảm trừ gia cảnh trước khi chốt bảng lương.",
      },
      {
        id: "m3",
        title: "3. Xử lý kỷ luật & chấm dứt hợp đồng hạn chế rủi ro tranh chấp",
        content:
          "Mọi quyết định kỷ luật hoặc đánh giá không hoàn thành công việc phải dựa trên quy chế đánh giá minh bạch, biên bản đối thoại có chữ ký các bên và tuân thủ đủ thời hạn báo trước theo luật.",
      },
    ],
    quiz: [
      {
        question: "Theo Bộ luật Lao động 2019, mức lương trong thời gian thử việc tối thiểu bằng bao nhiêu phần trăm mức lương chính thức của công việc đó?",
        options: ["70%", "80%", "85%", "90%"],
        answerIndex: 2,
      },
      {
        question: "Nhân viên làm thêm giờ vào ngày nghỉ hằng tuần (ban ngày) được hưởng tối thiểu bao nhiêu phần trăm đơn giá tiền lương giờ bình thường?",
        options: ["150%", "200%", "250%", "300%"],
        answerIndex: 1,
      },
      {
        question: "Khi doanh nghiệp muốn chấm dứt hợp đồng do nhân viên thường xuyên không hoàn thành công việc, điều kiện bắt buộc để đúng pháp luật là gì?",
        options: [
          "Trưởng phòng chỉ cần gửi tin nhắn thông báo nghỉ ngay hôm sau",
          "Có quy chế đánh giá mức độ hoàn thành công việc đã ban hành hợp lệ, bằng chứng đánh giá rõ ràng và báo trước đúng thời hạn luật định",
          "Cắt giảm lương trước để nhân viên tự nghỉ",
          "Không cần lập hồ sơ nếu nhân viên làm dưới 2 năm",
        ],
        answerIndex: 1,
      },
    ],
  },
  {
    slug: "hr-structured-recruiting-hrbp",
    category: "HR_OPERATIONS",
    skillName: "Tuyển dụng & Đánh giá Năng lực",
    title: "Tuyển dụng Đa kênh, Phỏng vấn Có cấu trúc & Tư duy HRBP",
    durationMinutes: 20,
    level: "INTERMEDIATE",
    summary:
      "Thiết kế phễu tuyển dụng tối ưu Time-to-Fill, xây phiếu chấm phỏng vấn chống thiên kiến và đồng hành giải bài toán nhân sự cùng quản lý tuyến.",
    modules: [
      {
        id: "m1",
        title: "1. Đọc phễu tuyển dụng & chẩn đoán nghẽn cổ chai",
        content:
          "Theo dõi 4 tỷ lệ: Ứng tuyển -> Sàng lọc đạt -> Qua phỏng vấn -> Nhận Offer (Offer Acceptance Rate). Nếu ứng viên từ chối Offer nhiều, cần xem lại trải nghiệm phỏng vấn, khung lương thị trường hoặc cách truyền thông kỳ vọng công việc.",
      },
      {
        id: "m2",
        title: "2. Phỏng vấn có cấu trúc (Structured Interview) & chống thiên kiến",
        content:
          "Dùng bộ câu hỏi thống nhất và thang chấm hành vi STAR cho cùng một vị trí giúp tăng độ chính xác dự báo hiệu suất, đồng thời loại bỏ hoàn toàn câu hỏi vi phạm quyền riêng tư hay phân biệt đối xử.",
      },
      {
        id: "m3",
        title: "3. Đồng hành cùng Hiring Manager khi yêu cầu 'vừa giỏi vừa rẻ'",
        content:
          "Mang dữ liệu khảo sát lương thị trường và số lượng hồ sơ thực tế trong 14 ngày đầu để cùng Hiring Manager phân tách tiêu chí Bắt buộc (Must-have) và Ưu tiên (Nice-to-have).",
      },
    ],
    quiz: [
      {
        question: "Khi tỷ lệ ứng viên từ chối thư mời nhận việc (Offer) tăng cao bất thường, chuyên viên Tuyển dụng nên ưu tiên làm gì trước?",
        options: [
          "Đăng tin tuyển gấp đôi số lượng mà không đổi quy trình",
          "Tổng hợp lý do từ chối (lương, thời gian phản hồi, mô tả công việc) và trao đổi bằng dữ liệu với Hiring Manager",
          "Rút ngắn thời gian suy nghĩ của ứng viên xuống còn 2 giờ",
          "Giảm tiêu chuẩn chuyên môn xuống mức thấp nhất",
        ],
        answerIndex: 1,
      },
      {
        question: "Lợi ích lớn nhất của Phỏng vấn có cấu trúc (Structured Interview) là gì?",
        options: [
          "Biến buổi phỏng vấn thành cuộc trò chuyện tự do không cần ghi chép",
          "Đánh giá công bằng giữa các ứng viên, giảm thiên kiến cảm tính và dự báo hiệu suất chính xác hơn",
          "Cho phép hỏi mọi câu hỏi đời tư để hiểu rõ ứng viên",
          "Loại bỏ nhu cầu sự tham gia của quản lý chuyên môn",
        ],
        answerIndex: 1,
      },
      {
        question: "Cách thuyết phục Hiring Manager điều chỉnh yêu cầu JD quá cao so với ngân sách là gì?",
        options: [
          "Tranh luận cảm tính rằng yêu cầu của họ vô lý",
          "Đưa dữ liệu thị trường lương, bản đồ nguồn ứng viên thực tế và đề xuất tách tiêu chí bắt buộc vs đào tạo thêm được",
          "Im lặng và kéo dài thời gian tuyển thêm 3 tháng",
          "Tự ý sửa JD mà không thông báo cho Hiring Manager",
        ],
        answerIndex: 1,
      },
    ],
  },

  // 5. HEALTHCARE_PHARMA
  {
    slug: "healthcare-clinical-pharmacy-gpp",
    category: "HEALTHCARE_PHARMA",
    skillName: "Dược lâm sàng & Thực hành GPP",
    title: "Tư vấn Dược lâm sàng, Cảnh giác Dược & Chuẩn GPP",
    durationMinutes: 25,
    level: "INTERMEDIATE",
    summary:
      "Quy trình khai thác thông tin người bệnh trước khi tư vấn thuốc, kiểm tra tương tác thuốc, quản lý bảo quản GPP và giới hạn an toàn chuyên môn.",
    modules: [
      {
        id: "m1",
        title: "1. Quy trình khai thác 5 câu hỏi trước khi tư vấn thuốc không kê đơn (WWHAM)",
        content:
          "Luôn xác định: Dùng cho ai (Who), Triệu chứng cụ thể (What), Kéo dài bao lâu (How long), Đã dùng thuốc gì (Action taken), và Đang mắc bệnh nền/dùng thuốc khác hay dị ứng không (Medication).",
      },
      {
        id: "m2",
        title: "2. Nhận diện dấu hiệu cờ đỏ (Red Flags) cần chuyển tuyến bác sĩ ngay",
        content:
          "Tuyệt đối không tự ý bán thuốc kê đơn khi không có đơn hợp lệ; nhận biết nhanh các triệu chứng nguy hiểm (sốt cao kéo dài, khó thở, đau ngực, phát ban toàn thân, phụ nữ mang thai có dấu hiệu bất thường) để khuyên khám bác sĩ kịp thời.",
      },
      {
        id: "m3",
        title: "3. Thực hành tốt cơ sở bán lẻ thuốc (GPP) & Cảnh giác dược",
        content:
          "Kiểm soát nhiệt độ/độ ẩm bảo quản chuẩn (≤30°C, độ ẩm ≤75%), nguyên tắc FEFO (hết hạn trước xuất trước), lưu trữ hồ sơ đơn thuốc và báo cáo phản ứng có hại của thuốc (ADR) theo quy định.",
      },
    ],
    quiz: [
      {
        question: "Khi khách hàng đến nhà thuốc yêu cầu mua kháng sinh mạnh mà không có đơn bác sĩ, Dược sĩ chuẩn GPP cần xử lý thế nào?",
        options: [
          "Bán ngay theo yêu cầu để giữ khách hàng thân thiết",
          "Giải thích rõ kháng sinh là thuốc kê đơn, phân tích rủi ro kháng thuốc/tác dụng phụ và hướng dẫn thăm khám bác sĩ",
          "Bán liều 2 ngày cho khách uống thử",
          "Đổi sang loại kháng sinh khác đắt hơn",
        ],
        answerIndex: 1,
      },
      {
        question: "Nguyên tắc FEFO trong quản lý kho thuốc đạt chuẩn GPP có nghĩa là gì?",
        options: [
          "Thuốc nhập sau xuất trước",
          "Thuốc có hạn sử dụng gần hơn được ưu tiên xuất trước",
          "Thuốc giá cao xuất trước",
          "Xuất ngẫu nhiên theo vị trí kệ",
        ],
        answerIndex: 1,
      },
      {
        question: "Bước quan trọng nhất trước khi tư vấn bất kỳ thuốc không kê đơn (OTC) nào là gì?",
        options: [
          "Giới thiệu chương trình khuyến mãi đang áp dụng",
          "Khai thác đầy đủ đối tượng dùng, triệu chứng, thời gian mắc, tiền sử dị ứng và các thuốc đang dùng kèm",
          "Hỏi ngân sách tối đa của khách hàng",
          "Chọn thuốc có biên lợi nhuận cao nhất",
        ],
        answerIndex: 1,
      },
    ],
  },
  {
    slug: "healthcare-patient-safety-communication",
    category: "HEALTHCARE_PHARMA",
    skillName: "Giao tiếp Y khoa & An toàn Người bệnh",
    title: "Giao tiếp Y khoa Đồng cảm & Quản trị An toàn Người bệnh",
    durationMinutes: 20,
    level: "INTERMEDIATE",
    summary:
      "Ứng dụng chuẩn bàn giao SBAR, giảm căng thẳng với người nhà bệnh nhân và văn hóa báo cáo sự cố y khoa không đổ lỗi để nâng cao an toàn.",
    modules: [
      {
        id: "m1",
        title: "1. Giao tiếp bàn giao chuyên môn chuẩn SBAR",
        content:
          "Sử dụng Situation (Tình trạng hiện tại) -> Background (Tiền sử/diễn tiến) -> Assessment (Đánh giá bước đầu) -> Recommendation (Đề xuất cần hỗ trợ) giúp giảm thiểu sai sót thông tin giữa các ca trực.",
      },
      {
        id: "m2",
        title: "2. Xử lý khi bệnh nhân hoặc người nhà bức xúc, lo lắng",
        content:
          "Giữ giọng nói bình tĩnh, lắng nghe cảm xúc sợ hãi đằng sau sự nóng giận, giải thích rõ quy trình ưu tiên phân loại cấp cứu bằng ngôn ngữ dễ hiểu thay vì thuật ngữ chuyên môn khô khan.",
      },
      {
        id: "m3",
        title: "3. Kiểm tra 5 đúng & văn hóa báo cáo sự cố sớm",
        content:
          "Tuân thủ nghiêm ngặt quy trình đối chiếu định danh người bệnh (tối thiểu 2 yếu tố: họ tên + ngày sinh) và chủ động báo cáo sự cố suýt xảy ra (Near-miss) để bịt lỗ hổng hệ thống.",
      },
    ],
    quiz: [
      {
        question: "Cấu trúc bàn giao thông tin lâm sàng SBAR gồm 4 thành phần nào?",
        options: [
          "Sales, Budget, Action, Result",
          "Situation, Background, Assessment, Recommendation",
          "Speed, Balance, Accuracy, Review",
          "Summary, Benefit, Analysis, Report",
        ],
        answerIndex: 1,
      },
      {
        question: "Để phòng tránh nhầm lẫn người bệnh trước khi thực hiện thủ thuật hoặc cấp phát thuốc, tiêu chuẩn an toàn yêu cầu gì?",
        options: [
          "Chỉ cần nhìn số giường bệnh",
          "Đối chiếu ít nhất 2 thông tin định danh độc lập (như họ tên đầy đủ và ngày sinh/mã bệnh nhân)",
          "Hỏi nhanh 'Anh có phải là bệnh nhân phòng 3 không?'",
          "Dựa vào trí nhớ của ca trực trước",
        ],
        answerIndex: 1,
      },
      {
        question: "Khi phát hiện một sai sót suýt xảy ra (Near-miss) trong quy trình cấp phát, thái độ chuẩn mực nhất là gì?",
        options: [
          "Giấu đi vì chưa gây hậu quả",
          "Ghi nhận và báo cáo theo quy trình an toàn để rà soát, ngăn ngừa tái diễn cho cả tập thể",
          "Chỉ nhắc riêng đồng nghiệp rồi bỏ qua",
          "Chờ đến cuối năm mới nêu ý kiến",
        ],
        answerIndex: 1,
      },
    ],
  },

  // 6. EDUCATION_TRAINING
  {
    slug: "education-lesson-design-classroom",
    category: "EDUCATION_TRAINING",
    skillName: "Thiết kế Giáo án & Quản lý Lớp học",
    title: "Thiết kế Giáo án Tương tác & Quản lý Lớp học Hiện đại",
    durationMinutes: 25,
    level: "INTERMEDIATE",
    summary:
      "Thiết kế mục tiêu học tập rõ đầu ra, tối ưu tỷ lệ học viên tương tác trong giờ dạy thử (Demo Class) và xử lý lớp học đa trình độ.",
    modules: [
      {
        id: "m1",
        title: "1. Cấu trúc bài giảng lấy người học làm trung tâm (TTT vs STT)",
        content:
          "Trong buổi dạy thử hoặc giảng dạy ngoại ngữ/kỹ năng, tránh để giáo viên nói chiếm >70% thời lượng. Áp dụng khung Lead-in (khởi động 5 phút) -> Presentation (giảng súc tích) -> Controlled Practice -> Freer Production để học viên thực hành ngay.",
      },
      {
        id: "m2",
        title: "2. Kỹ thuật kiểm tra mức độ hiểu bài (ICQ & CCQ)",
        content:
          "Thay vì hỏi 'Các em hiểu chưa?' (học viên thường gật đầu theo thói quen), hãy dùng câu hỏi kiểm tra khái niệm ngắn gọn (CCQ) và yêu cầu 1 học viên làm mẫu trước khi chia nhóm.",
      },
      {
        id: "m3",
        title: "3. Điều phối lớp học chênh lệch trình độ & học viên mất tập trung",
        content:
          "Chuẩn bị sẵn bài tập phân tầng (nhiệm vụ cốt lõi cho cả lớp + thử thách mở rộng cho nhóm khá), kết hợp ghép cặp hỗ trợ và giao vai trò chủ động cho học viên hay mất tập trung.",
      },
    ],
    quiz: [
      {
        question: "Vì sao câu hỏi 'Các em đã hiểu bài chưa?' thường kém hiệu quả trong lớp học?",
        options: [
          "Vì câu hỏi quá dài",
          "Vì học viên hay ngại hoặc trả lời 'rồi' theo quán tính dù thực tế chưa vận dụng được",
          "Vì giáo viên không được phép hỏi học viên",
          "Vì tốn quá nhiều thời gian kiểm tra",
        ],
        answerIndex: 1,
      },
      {
        question: "Khi lớp học có 20% học viên tiếp thu rất nhanh và 20% học viên yếu hơn mặt bằng chung, giải pháp giảng dạy bền vững nhất là gì?",
        options: [
          "Chỉ dạy theo tốc độ của nhóm giỏi nhất",
          "Chỉ lặp lại kiến thức cơ bản cho nhóm yếu suốt buổi",
          "Thiết kế hoạt động phân tầng có nhiệm vụ nền tảng chung kèm bài mở rộng cho nhóm khá và hỗ trợ có trọng điểm cho nhóm yếu",
          "Yêu cầu nhóm yếu tự học ở nhà",
        ],
        answerIndex: 2,
      },
      {
        question: "Trong một buổi dạy thử (Demo Teaching) kéo dài 20 phút, yếu tố nào thường giúp ứng viên ghi điểm cao nhất?",
        options: [
          "Đọc trọn vẹn 40 trang slide lý thuyết",
          "Mục tiêu bài học rõ ràng, tương tác học viên tự nhiên, kiểm tra mức độ hiểu và quản lý thời gian gọn gàng",
          "Kể thật nhiều chuyện cá nhân để tạo không khí vui vẻ",
          "Tránh gọi học viên phát biểu để không bị cháy giáo án",
        ],
        answerIndex: 1,
      },
    ],
  },
  {
    slug: "education-assessment-learner-retention",
    category: "EDUCATION_TRAINING",
    skillName: "Đánh giá Học tập & Đồng hành Học viên",
    title: "Đánh giá Đầu ra, Phản hồi Khích lệ & Giữ chân Học viên",
    durationMinutes: 20,
    level: "INTERMEDIATE",
    summary:
      "Xây thang đánh giá minh bạch, truyền đạt nhận xét giúp học viên tiến bộ nhanh và phối hợp hiệu quả với phụ huynh/học viên khi kết quả chưa đạt kỳ vọng.",
    modules: [
      {
        id: "m1",
        title: "1. Đánh giá quá trình (Formative) kết hợp đánh giá tổng kết (Summative)",
        content:
          "Đừng đợi tới kỳ thi cuối khóa mới phát hiện học viên hổng nền tảng. Các bài kiểm tra ngắn 5 phút sau mỗi chặng giúp điều chỉnh kế hoạch ôn tập kịp thời.",
      },
      {
        id: "m2",
        title: "2. Kỹ thuật phản hồi SBI (Tình huống – Hành vi – Tác động & Hướng sửa)",
        content:
          "Nhận xét cụ thể vào bài làm thay vì gắn nhãn năng lực ('Phần mở bài của em đã nêu rõ quan điểm; nếu bổ sung 1 ví dụ cụ thể ở đoạn 2, điểm lập luận sẽ tăng từ 6.0 lên 7.0').",
      },
      {
        id: "m3",
        title: "3. Trao đổi chuyên nghiệp với phụ huynh/học viên khi điểm chưa tăng",
        content:
          "Mang dữ liệu chuyên cần, lỗi lặp lại phổ biến và đề xuất kế hoạch đồng hành 2 tuần có mục tiêu đo được thay vì chỉ nói chung chung 'học viên chưa chăm'.",
      },
    ],
    quiz: [
      {
        question: "Khi phụ huynh phàn nàn điểm thi thử của con chưa tăng sau 1 tháng học, cách trao đổi chuyên nghiệp nhất của giáo viên là gì?",
        options: [
          "Khẳng định do học viên lười làm bài tập nên giáo viên không chịu trách nhiệm",
          "Trình bày dữ liệu cụ thể từng kỹ năng mạnh/yếu, nguyên nhân mất điểm và thống nhất kế hoạch kèm cặp 2 tuần tới",
          "Hứa chắc chắn tháng sau sẽ tăng 2 điểm để phụ huynh yên tâm",
          "Đề nghị chuyển học viên sang lớp giáo viên khác ngay",
        ],
        answerIndex: 1,
      },
      {
        question: "Đâu là cách sửa lỗi cho học viên hiệu quả nhất?",
        options: [
          "Chỉ ghi tổng điểm mà không ghi nhận xét",
          "Chỉ rõ điểm làm tốt, 1–2 lỗi trọng tâm ảnh hưởng nhiều nhất và hướng dẫn cách sửa cụ thể",
          "Gạch đỏ toàn bộ bài làm mà không giải thích",
          "Khen mọi bài làm đều xuất sắc dù còn nhiều lỗi",
        ],
        answerIndex: 1,
      },
      {
        question: "Vai trò chính của đánh giá quá trình (Formative Assessment) là gì?",
        options: [
          "Xếp hạng cuối khóa để loại học viên yếu",
          "Phát hiện sớm lỗ hổng kiến thức trong lúc học để điều chỉnh phương pháp giảng dạy kịp thời",
          "Thay thế hoàn toàn bài kiểm tra đầu vào",
          "Giảm bớt thời lượng tương tác trên lớp",
        ],
        answerIndex: 1,
      },
    ],
  },

  // 7. LEGAL_LOGISTICS
  {
    slug: "legal-commercial-contracts-risk",
    category: "LEGAL_LOGISTICS",
    skillName: "Pháp chế Hợp đồng & Quản trị Rủi ro",
    title: "Rà soát Hợp đồng Thương mại & Tư vấn Pháp chế Đồng hành Kinh doanh",
    durationMinutes: 25,
    level: "INTERMEDIATE",
    summary:
      "Nhận diện các điều khoản rủi ro chí mạng trong hợp đồng thương mại Việt Nam và tư vấn phương án bảo vệ công ty mà không cản trở tiến độ kinh doanh.",
    modules: [
      {
        id: "m1",
        title: "1. Checklist 7 điều khoản trọng yếu khi rà soát hợp đồng thương mại",
        content:
          "Kiểm tra kỹ: Tư cách pháp lý & thẩm quyền ký kết, Phạm vi nghiệm thu, Điều kiện thanh toán, Giới hạn bồi thường & phạt vi phạm (lưu ý trần phạt vi phạm 8% theo Luật Thương mại 2005), Bảo mật/Sở hữu trí tuệ, Bất khả kháng và Cơ quan giải quyết tranh chấp.",
      },
      {
        id: "m2",
        title: "2. Tư duy Pháp chế đồng hành (Business Partner) thay vì chỉ nói 'Không'",
        content:
          "Khi điều khoản đối tác có rủi ro, hãy phân loại rủi ro (Cao/Trung bình/Thấp) và đưa 2 phương án thay thế: điều chỉnh câu chữ giảm nghĩa vụ hoặc bổ sung biện pháp kiểm soát vận hành để Ban Giám đốc quyết định nhanh.",
      },
      {
        id: "m3",
        title: "3. Quản lý chứng cứ và xử lý vi phạm hợp đồng sớm",
        content:
          "Lưu vết toàn bộ biên bản nghiệm thu, thông báo nhắc nợ/khắc phục bằng văn bản theo đúng phương thức thông báo quy định trong hợp đồng để đảm bảo giá trị chứng cứ nếu phát sinh tranh chấp.",
      },
    ],
    quiz: [
      {
        question: "Theo Luật Thương mại 2005 của Việt Nam, mức phạt vi phạm tối đa đối với phần nghĩa vụ hợp đồng bị vi phạm (trừ trường hợp luật chuyên ngành có quy định khác) là bao nhiêu?",
        options: ["5%", "8%", "12%", "Không giới hạn"],
        answerIndex: 1,
      },
      {
        question: "Khi phòng Kinh doanh cần ký gấp hợp đồng theo mẫu của đối tác lớn nhưng có điều khoản bồi thường không giới hạn, chuyên viên Pháp chế nên làm gì?",
        options: [
          "Từ chối ký dứt khoát và không đưa phương án thay thế",
          "Ký đại để kịp doanh số quý",
          "Phân tích rõ mức độ rủi ro tài chính, đề xuất phương án đàm phán giới hạn trách nhiệm (Liability Cap) hoặc trình cấp thẩm quyền duyệt phương án giảm thiểu rủi ro",
          "Xóa lén điều khoản đó mà không báo đối tác",
        ],
        answerIndex: 2,
      },
      {
        question: "Vì sao phải kiểm tra thẩm quyền ký kết (người đại diện theo pháp luật hoặc giấy ủy quyền hợp lệ) trước khi ký hợp đồng?",
        options: [
          "Chỉ để làm đẹp hồ sơ lưu trữ",
          "Để tránh nguy cơ hợp đồng bị vô hiệu hoặc không phát sinh hiệu lực ràng buộc với pháp nhân đối tác",
          "Để giảm thuế giá trị gia tăng",
          "Để rút ngắn thời hạn bảo hành",
        ],
        answerIndex: 1,
      },
    ],
  },
  {
    slug: "logistics-incoterms-customs-lc",
    category: "LEGAL_LOGISTICS",
    skillName: "Xuất nhập khẩu, Chứng từ & Incoterms 2020",
    title: "Nghiệp vụ Xuất nhập khẩu, Chứng từ L/C & Incoterms 2020",
    durationMinutes: 25,
    level: "INTERMEDIATE",
    summary:
      "Phân biệt chuẩn điểm chuyển giao rủi ro & chi phí Incoterms 2020, rà soát bộ chứng từ L/C không sai biệt và xử lý sự cố thông quan/chậm tàu.",
    modules: [
      {
        id: "m1",
        title: "1. Phân biệt rõ điểm chuyển giao rủi ro và chi phí trong Incoterms 2020",
        content:
          "Nắm chắc các điều kiện phổ biến nhất tại Việt Nam: EXW, FOB, CIF (đường biển/thủy nội địa) và FCA, CPT, CIP, DAP, DDP (mọi phương thức). Đặc biệt lưu ý với CIF: người bán trả cước và bảo hiểm đến cảng đích nhưng rủi ro chuyển sang người mua ngay khi hàng lên tàu tại cảng bốc!",
      },
      {
        id: "m2",
        title: "2. Kiểm tra chéo bộ chứng từ XNK & L/C tránh phí bất hợp lệ (Discrepancy)",
        content:
          "Đối chiếu nhất quán tuyệt đối giữa Hợp đồng, Invoice, Packing List, Bill of Lading, C/O và nội dung L/C về tên hàng, mã HS, số lượng, cảng xếp/dỡ, ngày giao hàng muộn nhất (Latest Shipment Date) và thời hạn xuất trình chứng từ.",
      },
      {
        id: "m3",
        title: "3. Xử lý sự cố luồng đỏ hải quan, lưu container (DEM/DET) & rớt tàu",
        content:
          "Khi tờ khai phân luồng đỏ hoặc thiếu chứng từ kiểm tra chuyên ngành, ưu tiên thông báo sớm cho khách/kho, thương lượng gia hạn ngày miễn lưu bãi/vỏ container (Free time DEM/DET) và chuẩn bị hồ sơ chứng minh trị giá/mã HS minh bạch.",
      },
    ],
    quiz: [
      {
        question: "Theo điều kiện CIF (Incoterms 2020), rủi ro mất mát hoặc hư hỏng hàng hóa chuyển từ người bán sang người mua tại thời điểm nào?",
        options: [
          "Khi hàng về đến kho của người mua",
          "Khi hàng được giao lên boong tàu tại cảng bốc hàng",
          "Khi hàng được dỡ xuống cảng đích",
          "Khi người mua thanh toán xong tiền hàng",
        ],
        answerIndex: 1,
      },
      {
        question: "Phí DEM (Demurrage) và DET (Detention) trong vận tải container phát sinh do nguyên nhân gì?",
        options: [
          "Chi phí đóng bảo hiểm hàng hóa quốc tế",
          "Lưu container quá thời hạn miễn phí tại bãi cảng (DEM) và giữ vỏ container ngoài cảng quá hạn trả rỗng (DET)",
          "Thuế nhập khẩu bổ sung của cơ quan hải quan",
          "Phí chuyển đổi ngoại tệ tại ngân hàng",
        ],
        answerIndex: 1,
      },
      {
        question: "Khi kiểm tra bộ chứng từ xuất trình theo L/C, sai biệt nhỏ về tên cảng dỡ giữa Invoice và Bill of Lading dẫn đến hậu quả gì?",
        options: [
          "Ngân hàng tự động sửa giúp miễn phí",
          "Bộ chứng từ bị báo bất hợp lệ (Discrepancy), có nguy cơ bị trừ phí hoặc bị từ chối thanh toán nếu bên mua không chấp nhận",
          "Không ảnh hưởng gì nếu tổng tiền vẫn đúng",
          "Chỉ ảnh hưởng đến bảo hiểm hàng hóa",
        ],
        answerIndex: 1,
      },
    ],
  },

  // 8. TECH_PRODUCT
  {
    slug: "tech-scalable-system-reliability",
    category: "TECH_PRODUCT",
    skillName: "Kiến trúc Hệ thống & Tối ưu Hiệu năng",
    title: "Thiết kế Hệ thống Chịu tải, Tối ưu CSDL & Vận hành Ổn định",
    durationMinutes: 25,
    level: "INTERMEDIATE",
    summary:
      "Tư duy phân tích đánh đổi (trade-off) khi tối ưu truy vấn SQL, thiết kế Cache/Queue, chống lỗi dây chuyền và xử lý sự cố Production.",
    modules: [
      {
        id: "m1",
        title: "1. Quy trình 4 bước xử lý bài toán Thiết kế Hệ thống trong phỏng vấn",
        content:
          "Làm rõ yêu cầu chức năng & phi chức năng (QPS, độ trễ, tính nhất quán) -> Ước lượng sơ bộ tài nguyên -> Phác thảo kiến trúc cốt lõi (API, DB, Cache, Queue) -> Phân tích nút thắt cổ chai và đánh đổi (Trade-off).",
      },
      {
        id: "m2",
        title: "2. Tối ưu CSDL, chiến lược Cache và xử lý tác vụ bất đồng bộ",
        content:
          "Đọc kế hoạch thực thi truy vấn (EXPLAIN), đánh đúng chỉ mục tổng hợp (Composite Index), tránh lỗi N+1, chống Cache Stampede và đảm bảo tính bất biến (Idempotency) khi chạy lại hàng đợi.",
      },
      {
        id: "m3",
        title: "3. Quan sát hệ thống & Postmortem không đổ lỗi",
        content:
          "Đo 4 tín hiệu vàng (Latency, Traffic, Errors, Saturation), dùng Timeout + Circuit Breaker ngăn lỗi lan truyền và viết báo cáo sau sự cố tập trung vào sửa lỗ hổng hệ thống.",
      },
    ],
    quiz: [
      {
        question: "Khi một truy vấn API bỗng tăng độ trễ từ 40ms lên 3 giây do dữ liệu tăng gấp 10 lần, bước điều tra đầu tiên có giá trị nhất là gì?",
        options: [
          "Viết lại toàn bộ hệ thống bằng ngôn ngữ lập trình khác",
          "Kiểm tra chậm ở tầng nào bằng trace/log và chạy EXPLAIN trên truy vấn DB để phát hiện full-table scan hoặc N+1",
          "Khởi động lại máy chủ mỗi 15 phút",
          "Tăng gấp 10 lần bộ nhớ RAM mà không kiểm tra truy vấn",
        ],
        answerIndex: 1,
      },
      {
        question: "Vì sao các tác vụ gửi thông báo, xử lý file lớn hoặc gọi đối tác thanh toán cần khóa chống trùng lặp (Idempotency Key)?",
        options: [
          "Để nén dữ liệu nhỏ hơn",
          "Để đảm bảo khi mạng lỗi và hệ thống retry nhiều lần, nghiệp vụ không bị thực hiện lặp (ví dụ trừ tiền 2 lần)",
          "Để tăng tốc độ biên dịch mã nguồn",
          "Để thay thế xác thực người dùng",
        ],
        answerIndex: 1,
      },
      {
        question: "Mục tiêu chính của cơ chế Circuit Breaker khi gọi dịch vụ bên thứ ba là gì?",
        options: [
          "Tăng số lần thử lại lên vô hạn",
          "Ngắt nhanh yêu cầu tới dịch vụ đang lỗi để tránh treo toàn bộ hệ thống và kích hoạt phương án dự phòng",
          "Lưu mật khẩu người dùng an toàn hơn",
          "Tự động tạo bảng cơ sở dữ liệu",
        ],
        answerIndex: 1,
      },
    ],
  },
  {
    slug: "product-ba-prioritization-metrics",
    category: "TECH_PRODUCT",
    skillName: "Phân tích Nghiệp vụ & Quản trị Sản phẩm",
    title: "Phân tích Nghiệp vụ (BA), Ưu tiên Lộ trình & Đo lường Sản phẩm",
    durationMinutes: 25,
    level: "INTERMEDIATE",
    summary:
      "Chuyển hóa yêu cầu mơ hồ thành đặc tả rõ ràng, ưu tiên tính năng bằng RICE/Impact-Effort và bảo vệ quyết định sản phẩm bằng dữ liệu.",
    modules: [
      {
        id: "m1",
        title: "1. Đào sâu 'Tại sao' trước khi viết đặc tả (Problem before Solution)",
        content:
          "Các bên liên quan thường đề xuất sẵn giải pháp ('Thêm nút xuất Excel ở đây'). Nhiệm vụ của BA/PM là hỏi rõ bài toán cốt lõi, tần suất sử dụng và tiêu chí thành công đo được trước khi chốt thiết kế.",
      },
      {
        id: "m2",
        title: "2. Ưu tiên lộ trình công bằng bằng khung RICE & Chi phí cơ hội",
        content:
          "Đánh giá Reach (phạm vi ảnh hưởng) × Impact (mức tác động) × Confidence (độ chắc chắn) / Effort (công sức). Minh bạch tiêu chí giúp giải quyết xung đột khi nhiều phòng ban cùng đòi làm gấp.",
      },
      {
        id: "m3",
        title: "3. Viết User Story & Tiêu chí nghiệm thu (Acceptance Criteria) không kẽ hở",
        content:
          "Bao quát đủ luồng chính, trạng thái rỗng, trường hợp biên (edge cases), phân quyền và chỉ số theo dõi sau phát hành (North Star & Guardrail Metrics).",
      },
    ],
    quiz: [
      {
        question: "Khi phòng Kinh doanh và phòng Vận hành cùng yêu cầu làm gấp 2 tính năng lớn nhưng đội kỹ thuật chỉ đủ nguồn lực làm 1 tính năng trong sprint này, PM/BA nên xử lý thế nào?",
        options: [
          "Chọn tính năng của người nói to hơn trong cuộc họp",
          "Đưa cả hai vào cùng một khung đánh giá tác động mục tiêu kinh doanh vs công sức (như RICE) và thống nhất minh bạch với các bên",
          "Ép đội kỹ thuật làm thêm giờ cả hai tính năng",
          "Tự chọn ngẫu nhiên rồi gửi email thông báo sau",
        ],
        answerIndex: 1,
      },
      {
        question: "Vì sao một tính năng sản phẩm nên có cả chỉ số mục tiêu (Success Metric) lẫn chỉ số bảo vệ (Guardrail Metric)?",
        options: [
          "Để báo cáo trông nhiều số liệu hơn",
          "Để đảm bảo việc tối ưu chỉ số mục tiêu không làm suy giảm trải nghiệm cốt lõi hoặc hiệu năng hệ thống",
          "Để thay thế hoàn toàn giai đoạn kiểm thử QA",
          "Chỉ cần dùng cho công ty trên 1.000 nhân sự",
        ],
        answerIndex: 1,
      },
      {
        question: "Thành phần bắt buộc giúp giảm hiểu nhầm nhất giữa BA/PM và đội kỹ thuật/QA trong tài liệu yêu cầu là gì?",
        options: [
          "Hình nền trang bìa đẹp",
          "Tiêu chí nghiệm thu rõ ràng (Acceptance Criteria) bao gồm cả các trường hợp ngoại lệ và phân quyền",
          "Đoạn văn mô tả chung chung dài 5 trang",
          "Danh sách tên toàn bộ khách hàng",
        ],
        answerIndex: 1,
      },
    ],
  },
];
