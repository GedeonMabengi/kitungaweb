// src/navigation/RootNavigator.tsx
import * as React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import type { RootStackParamList } from './types';
import { MainDrawer } from './MainDrawer';

// Screens
import ArticleShowScreen         from '../screens/articles/ArticleShowScreen';
import ArticleCreateScreen       from '../screens/articles/ArticleCreateScreen';
import ArticleEditScreen         from '../screens/articles/ArticleEditScreen';

import CategoryShowScreen        from '../screens/categories/CategoryShowScreen';
import CategoryCreateScreen      from '../screens/categories/CategoryCreateScreen';
import CategoryEditScreen        from '../screens/categories/CategoryEditScreen';

import StockMovementCreateScreen from '../screens/stock/movements/StockMovementCreateScreen';

import CashListScreen            from '../screens/cash/CashListScreen';
import CashShowScreen            from '../screens/cash/CashShowScreen';

import SaleShowScreen            from '../screens/sales/SaleShowScreen';

import ReportsSalesScreen        from '../screens/reports/ReportsSalesScreen';
import ReportsCashScreen         from '../screens/reports/ReportsCashScreen';
import ReportsStockScreen        from '../screens/reports/ReportsStockScreen';

import UserShowScreen            from '../screens/admin/users/UserShowScreen';
import UserCreateScreen          from '../screens/admin/users/UserCreateScreen';
import UserEditScreen            from '../screens/admin/users/UserEditScreen';

import PasswordScreen            from '../screens/settings/PasswordScreen';
import AppearanceScreen          from '../screens/settings/AppearanceScreen';
import TwoFactorScreen           from '../screens/settings/TwoFactorScreen';
import PrinterScreen             from '../screens/settings/PrinterScreen';

import SearchScreen              from '../screens/SearchScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
    const { t } = useTranslation();

    return (
        <Stack.Navigator
            screenOptions={{
                headerStyle: { backgroundColor: '#FFFFFF' },
                headerTintColor: '#18181B',
                headerTitleStyle: { fontWeight: '600', fontSize: 16 },
                headerShadowVisible: false,
                headerBackTitle: t('common.back'),
                contentStyle: { backgroundColor: '#FAFAFA' },
            }}
        >
            <Stack.Screen
                name="Main"
                component={MainDrawer}
                options={{ headerShown: false }}
            />

            <Stack.Screen name="Articles.Show"        component={ArticleShowScreen}         options={{ title: t('nav.articleShow') }} />
            <Stack.Screen name="Articles.Create"      component={ArticleCreateScreen}       options={{ title: t('nav.articleCreate') }} />
            <Stack.Screen name="Articles.Edit"        component={ArticleEditScreen}         options={{ title: t('nav.articleEdit') }} />

            <Stack.Screen name="Categories.Show"      component={CategoryShowScreen}        options={{ title: t('nav.categoryShow') }} />
            <Stack.Screen name="Categories.Create"    component={CategoryCreateScreen}      options={{ title: t('nav.categoryCreate') }} />
            <Stack.Screen name="Categories.Edit"      component={CategoryEditScreen}        options={{ title: t('nav.categoryEdit') }} />

            <Stack.Screen name="Stock.MovementCreate" component={StockMovementCreateScreen} options={{ title: t('nav.movementCreate') }} />

            <Stack.Screen name="Cash.List"            component={CashListScreen}            options={{ title: t('nav.cashList') }} />
            <Stack.Screen name="Cash.Show"            component={CashShowScreen}            options={{ title: t('nav.cashShow') }} />

            <Stack.Screen name="Sales.Show"           component={SaleShowScreen}            options={{ title: t('nav.saleShow') }} />

            <Stack.Screen name="Reports.Sales"        component={ReportsSalesScreen}        options={{ title: t('nav.reportSales') }} />
            <Stack.Screen name="Reports.Cash"         component={ReportsCashScreen}         options={{ title: t('nav.reportCash') }} />
            <Stack.Screen name="Reports.Stock"        component={ReportsStockScreen}        options={{ title: t('nav.reportStock') }} />

            <Stack.Screen name="Admin.Users.Show"     component={UserShowScreen}            options={{ title: t('nav.userShow') }} />
            <Stack.Screen name="Admin.Users.Create"   component={UserCreateScreen}          options={{ title: t('nav.userCreate') }} />
            <Stack.Screen name="Admin.Users.Edit"     component={UserEditScreen}            options={{ title: t('nav.userEdit') }} />

            <Stack.Screen name="Settings.Password"    component={PasswordScreen}            options={{ title: t('nav.password') }} />
            <Stack.Screen name="Settings.Appearance"  component={AppearanceScreen}          options={{ title: t('nav.appearance') }} />
            <Stack.Screen name="Settings.TwoFactor"   component={TwoFactorScreen}           options={{ title: t('nav.twoFactor') }} />
            <Stack.Screen name="Settings.Printer"     component={PrinterScreen}             options={{ title: t('nav.printer') }} />

            <Stack.Screen name="Search"               component={SearchScreen}              options={{ title: t('nav.search') }} />
        </Stack.Navigator>
    );
}