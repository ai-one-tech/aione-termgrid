/**
 * [INPUT]: 依赖 React 的 forwardRef/useEffect;依赖 lib/utils 的 cn 合并 className
 * [OUTPUT]: 导出 Sheet 右侧抽屉容器及 SheetContent/SheetHeader/SheetFooter/SheetTitle/SheetDescription 子组件
 * [POS]: components/ui 的基础抽屉外壳,SettingsPanel 与 CellConfigDrawer 共用;按下 ESC 关闭最顶层的打开抽屉
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import * as React from "react"
import { cn } from "../../lib/utils"

// ESC 关闭栈:按挂载顺序记录已打开抽屉的标识。
// ESC 只触发栈顶抽屉,保证嵌套抽屉(SettingsPanel > CellConfigDrawer)逐层关闭,而不是同时消失。
const escapeStack: symbol[] = []

function useEscapeToClose(open: boolean, onOpenChange: ((open: boolean) => void) | undefined) {
  React.useEffect(() => {
    if (!open) return
    const id = Symbol("sheet")
    escapeStack.push(id)

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      if (escapeStack[escapeStack.length - 1] !== id) return
      event.preventDefault()
      onOpenChange?.(false)
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      const index = escapeStack.indexOf(id)
      if (index !== -1) escapeStack.splice(index, 1)
    }
  }, [open, onOpenChange])
}

const Sheet = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { open?: boolean; onOpenChange?: (open: boolean) => void }
>(({ className, children, open, onOpenChange, ...props }, ref) => {
  useEscapeToClose(!!open, onOpenChange)

  if (!open) return null

  return (
    <div data-testid="sheet" className="fixed inset-0 z-50" ref={ref} {...props}>
      <div className="fixed inset-0 bg-black/80" />
      <div className={cn(
        "fixed right-0 top-0 z-50 h-full w-full bg-[var(--vscode-editor-background,#1e1e1e)] shadow-lg transition ease-in-out data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-lg flex flex-col",
        className
      )}>
        <button
          onClick={() => onOpenChange?.(false)}
          className="absolute right-4 top-4 rounded-full opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 z-50"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
          <span className="sr-only">Close</span>
        </button>
        {children}
      </div>
    </div>
  )
})
Sheet.displayName = "Sheet"

const SheetContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={className} {...props} />
))
SheetContent.displayName = "SheetContent"

const SheetHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "flex flex-col space-y-2 text-center sm:text-left",
      className
    )}
    {...props}
  />
)
SheetHeader.displayName = "SheetHeader"

const SheetFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2",
      className
    )}
    {...props}
  />
)
SheetFooter.displayName = "SheetFooter"

const SheetTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h2
    ref={ref}
    className={cn(
      "text-lg font-semibold leading-none tracking-tight",
      className
    )}
    {...props}
  />
))
SheetTitle.displayName = "SheetTitle"

const SheetDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
))
SheetDescription.displayName = "SheetDescription"

export { Sheet, SheetContent, SheetHeader, SheetFooter, SheetTitle, SheetDescription }
