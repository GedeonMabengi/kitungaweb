// src/components/layout/AppSidebar.tsx
import * as React from 'react';
import { StyleSheet, View } from 'react-native';
import {
    DrawerContentScrollView,
    DrawerContentComponentProps,
} from '@react-navigation/drawer';
import { useTranslation } from 'react-i18next';
import {
    LayoutGrid,
    Package,
    FolderTree,
    Warehouse,
    Wallet,
    ShoppingCart,
    BarChart3,
    Users,
    Settings,
    BookOpen,
} from 'lucide-react-native';

import type { NavItem } from '../../types/navigation';
import { ROUTES } from '../../navigation/routes';
import { AppLogo } from './AppLogo';
import { NavMain } from './NavMain';
import { NavFooter } from './NavFooter';
import { NavUser } from './NavUser';
import { useAuthorization } from '../../lib/authorization';
import { Printer } from 'lucide-react-native';

const mainNavItems: NavItem[] = [
    { title: 'nav.dashboard',  route: ROUTES.Dashboard,        icon: LayoutGrid },
    { title: 'nav.pos',      route: ROUTES.Sales.POS,        icon: ShoppingCart },
    { title: 'nav.articles', route: ROUTES.Articles.List,    icon: Package },
    { title: 'nav.categories', route: ROUTES.Categories.List,  icon: FolderTree },
    { title: 'nav.stock',    route: ROUTES.Stock.Movements,  icon: Warehouse },
    { title: 'nav.cash',     route: ROUTES.Cash.Dashboard,   icon: Wallet },
    { title: 'nav.sales',    route: ROUTES.Sales.List,       icon: ShoppingCart },
    { title: 'nav.reports',  route: ROUTES.Reports.Index,    icon: BarChart3 },
];

const adminNavItems: NavItem[] = [
    { title: 'nav.users', route: ROUTES.Admin.Users.List, icon: Users },
];

const settingsNavItems: NavItem[] = [
    { title: 'nav.settings', route: ROUTES.Settings.Profile, icon: Settings },
    { title: 'nav.printer', route: ROUTES.Settings.Printer, icon: Printer },
];


const footerNavItems: NavItem[] = [
    {
        title: 'nav.documentation',
        route: 'https://laravel.com/docs',
        icon: BookOpen,
    },
];

/** Les titres des entrées sont des clés de traduction, traduites dans NavMain/NavFooter. */
export function AppSidebar(props: DrawerContentComponentProps) {
    const { t } = useTranslation();
    const { hasPermission } = useAuthorization();
    const visibleMain = mainNavItems.filter((item) => item.route !== ROUTES.Reports.Index || hasPermission('reports.view'));

    return (
        <DrawerContentScrollView
            {...props}
            contentContainerStyle={styles.container}
        >
            <View style={styles.header}>
                <AppLogo />
            </View>

            <View style={styles.content}>
                <NavMain
                    items={visibleMain}
                    label={t('nav.groupPlatform')}
                    navigation={props.navigation}
                />
                {hasPermission('users.manage') ? (
                    <NavMain
                        items={adminNavItems}
                        label={t('nav.groupAdmin')}
                        navigation={props.navigation}
                    />
                ) : null}
                <NavMain
                    items={settingsNavItems}
                    label={t('nav.groupSettings')}
                    navigation={props.navigation}
                />
            </View>

            <View style={styles.footer}>
                <NavFooter items={footerNavItems} navigation={props.navigation} />
                <NavUser />
            </View>
        </DrawerContentScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flexGrow: 1, paddingBottom: 8 },
    header: {
        paddingHorizontal: 16,
        paddingTop: 8,
        paddingBottom: 12,
    },
    content: { flex: 1, gap: 8 },
    footer: {
        marginTop: 'auto',
        paddingTop: 8,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: '#E4E4E7',
    },
});