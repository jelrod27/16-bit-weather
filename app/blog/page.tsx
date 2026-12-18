import { renderBlogArchive, blogMetadata } from './blog-archive'

export const metadata = blogMetadata()

export default function BlogIndexPage(): React.JSX.Element {
  return renderBlogArchive()
}
