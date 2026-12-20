import { Link } from 'react-router-dom'
import { useApp } from '../lib/state'
import { Title } from '../components/UI'
export function Info({ terms = false }) {
  const { user, t } = useApp()
  return (
    <section className="card pad">
      <Title>
        {terms ? 'Điều khoản và quyền riêng tư|Terms and privacy' : 'Giới thiệu TramSpace|About TramSpace'}
      </Title>
      <p>
        {t(
          terms
            ? 'Điều khoản và chính sách quyền riêng tư đang chờ phê duyệt. Chưa có văn bản chính thức được công bố tại đây.|Terms and privacy policy are awaiting approval. No official text has been published here.'
            : 'TramSpace là nơi chia sẻ bài viết, trò chuyện với bạn bè và tham gia cộng đồng. Nội dung giới thiệu chính thức đang chờ phê duyệt.' +
                '|TramSpace is a place to share posts, chat with friends and join communities. The official introduction is awaiting approval.',
        )}
      </p>
      <Link to={terms ? '/settings/privacy' : user ? '/' : '/login'}>
        {t(terms ? 'Cài đặt quyền riêng tư|Privacy settings' : user ? 'Bảng tin|Feed' : 'Đăng nhập|Sign in')}
      </Link>
    </section>
  )
}
