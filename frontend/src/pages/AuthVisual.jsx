import { Heart, MessageCircle, Send, Users, MessagesSquare } from 'lucide-react'
import { useApp } from '../lib/state'

export default function AuthVisual({ signup }) {
  const { t } = useApp()
  return (
    <div className="entry-art" aria-hidden="true">
      <div>
        <div className="entry-mark">
          <img src="/dark.svg" alt="" />
          TramSpace
        </div>
        <p>
          {t(
            'Khám phá không gian sáng tạo, kết nối cộng đồng và chia sẻ những khoảnh khắc đáng nhớ.|Find creative spaces, connect with your community and share moments worth remembering.',
          )}
        </p>
        <div className="entry-stories">
          {signup ? (
            <>
              <div className="entry-person">
                <img src="/auth/lan.webp" alt="" />
                <div>
                  Lan Anh
                  <small>{t('Vừa tham gia cộng đồng|Just joined the community')}</small>
                </div>
              </div>
              <div>
                <img className="entry-scene" src="/auth/forest.webp" alt="" />
                <strong>{t('Một sớm giữa đồi thông|Morning in the pine hills')}</strong>
              </div>
              <div>
                <MessageCircle />{' '}
                {t('“Cuối tuần này mình cũng muốn đến đây!”|“I’d love to go there this weekend!”')}
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="entry-person">
                  <img src="/auth/minh.webp" alt="" />
                  <div>
                    Minh Tú
                    <small>{t('Vừa chia sẻ một bài viết|Just shared a post')}</small>
                  </div>
                </div>
                <strong>
                  {t('Bí quyết tối ưu hóa không gian làm việc|How to make the most of your workspace')}
                </strong>
                <small>
                  {t(
                    'Một góc bàn cạnh cửa sổ, vài chậu cây nhỏ và một chút nắng sớm.|A desk by the window, a few plants and a little morning light.',
                  )}
                </small>
                <div className="entry-reactions">
                  <Heart />
                  <MessageCircle />
                  <Send />
                </div>
              </div>
              <div>
                <div className="entry-community"><Users /><img src="/auth/member.webp" alt="" /><img src="/auth/member2.webp" alt="" /><img src="/auth/lan.webp" alt="" /></div>
                <strong>{t('Góc sáng tạo|Creative corner')}</strong>
                <small>{t('12 thành viên mới tham gia hôm nay.|12 new members today.')}</small>
              </div>
              <div>
                <MessagesSquare />
                <strong>{t('Tin nhắn mới|New message')}</strong>
                <small>
                  {t('Chào bạn! Bạn đã xem bản thảo mới chưa?|Hi! Have you seen the latest draft?')}
                </small>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
