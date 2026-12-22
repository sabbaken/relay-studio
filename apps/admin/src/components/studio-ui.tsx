import { RotateCcw, Trash2 } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from './ui/alert-dialog';
import { Button } from './ui/button';
import type { ComponentProps, ComponentType, ReactNode } from 'react';
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from './ui/breadcrumb';
import { Separator } from './ui/separator';
import { TableRow } from './ui/table';
import { SidebarTrigger } from './ui/sidebar';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from './ui/empty';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';

export function StudioHeader({ title, parent, children, center, sidebar = true, className }: {
  title: string; parent?: { title: string; onClick: () => void }; children?: ReactNode; center?: ReactNode; sidebar?: boolean; className?: string;
}) {
  return <header className={`studio-header flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-4 py-2 ${className ?? ''}`}>
    <div className="flex items-center gap-3">
      {sidebar && <><SidebarTrigger /><Separator orientation="vertical" className="data-[orientation=vertical]:h-4" /></>}
      <Breadcrumb><BreadcrumbList>
        {parent && <>
          <BreadcrumbItem><BreadcrumbLink asChild>
            <button type="button" onClick={parent.onClick}>{parent.title}</button>
          </BreadcrumbLink></BreadcrumbItem>
          <BreadcrumbSeparator />
        </>}
        <BreadcrumbItem><BreadcrumbPage>{title}</BreadcrumbPage></BreadcrumbItem>
      </BreadcrumbList></Breadcrumb>
    </div>
    {center && <div className="studio-header-center">{center}</div>}
    {children && <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>}
  </header>;
}

export function EmptyState({ icon: Icon, title, description, children }: {
  icon: ComponentType; title: string; description?: string; children?: ReactNode;
}) {
  return <Empty className="border border-dashed">
    <EmptyHeader><EmptyMedia variant="icon"><Icon /></EmptyMedia><EmptyTitle>{title}</EmptyTitle>
      {description && <EmptyDescription>{description}</EmptyDescription>}
    </EmptyHeader>
    {children && <EmptyContent>{children}</EmptyContent>}
  </Empty>;
}

export function StudioSelect<T extends string>({ id, value, options, onChange, disabled }: {
  id: string; value: T; options: { value: T; label: string; icon?: string; image?: string }[]; disabled?: boolean; onChange: (value: T) => void;
}) {
  return <Select disabled={disabled} value={value} onValueChange={(selected) => {
    const option = options.find((item) => item.value === selected);
    if (option) onChange(option.value);
  }}>
    <SelectTrigger id={id} className="w-full"><SelectValue placeholder="Choose an option" /></SelectTrigger>
    <SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.image && <img src={option.image} alt="" className="size-5 shrink-0 object-contain" />}{option.icon && <span aria-hidden="true">{option.icon}</span>}{option.label}</SelectItem>)}</SelectContent>
  </Select>;
}

export function DeleteIconAction({ label, description, confirmLabel, disabled, onDelete }: {
  label: string; description: string; confirmLabel: string; disabled: boolean; onDelete: () => void;
}) {
  return <ConfirmIconAction icon={Trash2} {...{ label, description, confirmLabel, disabled }} onConfirm={onDelete} />;
}

export function ResetAnalyticsAction({ label, description, disabled, onReset }: {
  label: string; description: string; disabled: boolean; onReset: () => void;
}) {
  return <ConfirmIconAction icon={RotateCcw} label={label} description={description} confirmLabel="Reset analytics"
    disabled={disabled} onConfirm={onReset} />;
}

function ConfirmIconAction({ icon: Icon, label, description, confirmLabel, disabled, onConfirm }: {
  icon: typeof Trash2; label: string; description: string; confirmLabel: string; disabled: boolean; onConfirm: () => void;
}) {
  return <AlertDialog>
    <AlertDialogTrigger asChild>
      <Button variant="ghost" size="icon-sm" className="text-destructive hover:text-destructive" disabled={disabled} aria-label={label} title={label}>
        <Icon />
      </Button>
    </AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{label}?</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction variant="destructive" disabled={disabled} onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}

export function EditableTableRow({ onEdit, ...props }: Omit<ComponentProps<typeof TableRow>, 'onClick'> & { onEdit: () => void }) {
  return <TableRow {...props} className="cursor-pointer" onClick={(event) => {
    const target = event.target as Element;
    if (event.currentTarget.contains(target) && !target.closest('[data-row-actions]')) onEdit();
  }} />;
}
