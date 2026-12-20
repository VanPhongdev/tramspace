import { copy } from '../../lib/copy'
import { useEffect, useState, useRef } from 'react'
import { X, ArrowLeft, ImagePlus, ChevronDown, Check, Replace } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Dialog, Icon, Person, Menu, Failure } from '../UI'
import { useApp, useAction, useGuard, request } from '../../lib/state'
import { acceptFiles } from '../../lib/forms'
import api from '../../lib/api'
export function Preview({ file, alt }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    ref.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <img ref={ref} alt={alt} />
}
export function Audience({ value, change }) {
  const { t } = useApp(),
    choices = { FRIENDS: copy.friendsAlt, PUBLIC: copy.public, PRIVATE: copy.onlyMe }
  return (
    <Menu
      label={copy.audience}
      trigger={
        <>
          {t(choices[value])}
          <ChevronDown />
        </>
      }
    >
      {(close) =>
        Object.entries(choices).map(([k, label]) => (
          <button
            type="button"
            key={k}
            onClick={() => {
              change(k)
              close()
            }}
          >
            {t(label)}
            {value === k && <Check />}
          </button>
        ))
      }
    </Menu>
  )
}
export default function CreatePost({ initial = {}, post, close }) {
  const { t, user, notify } = useApp(),
    navigate = useNavigate()
  const [text, set] = useState(initial.text ?? post?.content ?? ''),
    [items, update] = useState(
      initial.items ?? post?.images.map((url, i) => ({ url, id: post.assetIds[i] })) ?? [],
    ),
    [audience, pick] = useState(initial.audience ?? post?.visibility ?? user.defaultAudience ?? 'FRIENDS')
  const [warning, warn] = useState(false),
    [error, fail] = useState(),
    [progress, show] = useState(0),
    attempt = useRef(initial.attempt || {})
  const dirty = !!(text || items.length || post)
  useGuard(dirty)
  const save = useAction(
    async () => {
      const files = items.filter((x) => x.file).map((x) => x.file)
      show(0)
      if (!post) return api.createPost(text, files, audience, show, attempt.current)
      let ids = await api.upload(files, 'POST', show)
      return request('posts/' + post.id, 'PATCH', {
        text,
        audience,
        assetIds: items.map((x) => x.id || ids.shift()),
        version: post.version,
      })
    },
    () => {
      close()
      notify(copy.postSaved)
      if (!post) navigate('/')
    },
  )
  function change(fn, value) {
    attempt.current = {}
    fail(null)
    fn(value)
  }
  function select(e, index) {
    const files = Array.from(e.target.files)
    e.target.value = ''
    if (!files.length) return
    const invalid = acceptFiles(files, items.length - (index == null ? 0 : 1))
    if (invalid) return fail(invalid)
    const next = items.slice()
    next.splice(
      index ?? items.length,
      index == null ? 0 : 1,
      ...files.map((file) => ({ file, key: crypto.randomUUID() })),
    )
    change(update, next)
  }
  const exit = () => {
    if (!save.isPending) {
      if (warning) warn(false)
      else if (dirty) warn(true)
      else close()
    }
  }
  return (
    <Dialog
      title={warning ? copy.discardUnsavedChanges : post ? copy.editPost : copy.createPost}
      variant="compose"
      close={exit}
    >
      {warning ? (
        <div className="row wrap">
          <button onClick={() => warn(false)}>{t(copy.keepWriting)}</button>
          {!post && (
            <button onClick={() => close({ items, text, audience, attempt: attempt.current })}>
              {t(copy.keepDraft)}
            </button>
          )}
          <button className="danger" onClick={() => close()}>
            {t(copy.discard)}
          </button>
        </div>
      ) : (
        <fieldset disabled={save.isPending}>
          <div className="row between">
            <Person user={user} />
            <Audience value={audience} change={(v) => change(pick, v)} />
          </div>
          <textarea
            autoFocus
            aria-label={t(copy.postText)}
            placeholder={t(copy.whatSOnYourMind)}
            value={text}
            onChange={(e) => change(set, e.target.value)}
            maxLength={5000}
          />
          <div className="media-grid preview">
            {items.map((x, i) => (
              <div key={x.key || x.id}>
                {x.file ? (
                  <Preview file={x.file} alt={x.file.name} />
                ) : (
                  <img
                    crossOrigin={x.url?.includes('/api/v1/assets/') ? 'use-credentials' : undefined}
                    src={x.url}
                    alt={t(copy.image) + ' ' + (i + 1)}
                  />
                )}
                <div className="row wrap">
                  <Icon
                    label={copy.removePhoto}
                    onClick={() =>
                      change(
                        update,
                        items.filter((a) => a !== x),
                      )
                    }
                  >
                    <X />
                  </Icon>
                  <label className="file" title={t(copy.replacePhoto)}>
                    <Replace />
                    <input
                      aria-label={t(copy.replacePhoto)}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => select(e, i)}
                    />
                  </label>
                  {i > 0 && (
                    <Icon
                      label={copy.moveEarlier}
                      onClick={() => {
                        const next = items.slice()
                        next.splice(i - 1, 0, ...next.splice(i, 1))
                        change(update, next)
                      }}
                    >
                      <ArrowLeft />
                    </Icon>
                  )}
                </div>
              </div>
            ))}
          </div>
          <small>JPEG, PNG, WebP · 8 MiB · 4096 × 4096</small>
          <Failure error={error || save.error} />
          {save.isPending && (
            <p role="status">
              {t(copy.sending)} {progress}/{items.filter((x) => x.file).length}
            </p>
          )}
          <div className="row between sticky">
            <label className="file">
              <ImagePlus />
              {t(copy.addPhotos)} {items.length}/10
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => select(e)}
              />
            </label>
            <button
              className="primary"
              onClick={() => (text.trim() || items.length ? save.mutate() : fail(copy.addTextOrAPhoto))}
            >
              {t(save.error ? copy.retry : post ? copy.save : copy.postAlt)}
            </button>
          </div>
        </fieldset>
      )}
    </Dialog>
  )
}
